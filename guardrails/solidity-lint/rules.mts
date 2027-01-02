import type {
  AstNode,
  ContractDefinition,
  FunctionDefinition,
  Literal,
  MemberAccess,
  ModifierInvocation,
  StateMutability,
  StructDefinition,
  VariableDeclaration,
  Visibility,
} from './ast.mts';
import type { Project, SourceFile } from './project.mts';
import { execFileSync } from 'node:child_process';
import { relative } from 'node:path';
import {
  isCall,
  isContract,
  isFunction,
  isImport,
  isMemberAccess,
  isStruct,
  isText,
  isVariable,
  typeName,
  walk,
} from './ast.mts';

export type Finding = {
  readonly file: SourceFile;
  readonly node: AstNode;
  /** The name that an exception of a config gives. */
  readonly element: string;
  readonly problem: string;
};

export type RuleResult = {
  /** How many elements the rule judged. */
  readonly examined: number;
  readonly findings: readonly Finding[];
};

////////////////////////////////////////////////////////////////////////////////
// What a rule looks at
////////////////////////////////////////////////////////////////////////////////

export type ContractSelector = {
  /** Paths, relative to the project. */
  readonly files: RegExp;
  readonly names?: RegExp;
  /** Only the contracts that inherit, at any depth, one that is declared in these files. */
  readonly extendsFrom?: RegExp;
};

export type FunctionSelector = {
  readonly files: RegExp;
  readonly names?: RegExp;
  readonly visibility?: readonly Visibility[];
  readonly stateMutability?: readonly StateMutability[];
};

type SelectedContract = {
  readonly file: SourceFile;
  readonly contract: ContractDefinition;
};

type SelectedFunction = SelectedContract & {
  readonly fn: FunctionDefinition;
  readonly element: string;
};

function _basesOf(project: Project, contract: ContractDefinition): ContractDefinition[] {
  return contract.linearizedBaseContracts.slice(1).map((id: number) => {
    const base = project.nodeOf(id);
    if (!isContract(base)) throw new Error(`A base of ${contract.name} is a ${base.nodeType}, not a contract.`);

    return base;
  });
}

function _contracts(project: Project, selector: ContractSelector): SelectedContract[] {
  const { files, names, extendsFrom } = selector;

  return project.files
    .filter((file: SourceFile) => files.test(file.path))
    .flatMap((file: SourceFile) =>
      file.tree.nodes.filter(isContract).map((contract: ContractDefinition) => ({
        file,
        contract,
      })),
    )
    .filter(({ contract }: SelectedContract) => names?.test(contract.name) ?? true)
    .filter(
      ({ contract }: SelectedContract) =>
        extendsFrom === undefined ||
        _basesOf(project, contract).some((base: ContractDefinition) => extendsFrom.test(project.pathOf(base))),
    );
}

function _functionsOf({ file, contract }: SelectedContract): SelectedFunction[] {
  return contract.nodes
    .filter(isFunction)
    .filter((fn: FunctionDefinition) => fn.kind === 'function')
    .map((fn: FunctionDefinition) => ({
      file,
      contract,
      fn,
      element: `${contract.name}.${fn.name}(${fn.parameters.parameters.map(typeName).join(',')})`,
    }));
}

function _functions(project: Project, selector: FunctionSelector): SelectedFunction[] {
  const { files, names, visibility, stateMutability } = selector;

  return _contracts(project, { files })
    .flatMap(_functionsOf)
    .filter(({ fn }: SelectedFunction) => names?.test(fn.name) ?? true)
    .filter(({ fn }: SelectedFunction) => visibility?.includes(fn.visibility) ?? true)
    .filter(({ fn }: SelectedFunction) => stateMutability?.includes(fn.stateMutability) ?? true);
}

function _judgeFunctions(
  functions: readonly SelectedFunction[],
  problemOf: (selected: SelectedFunction) => string | undefined,
): RuleResult {
  const findings: Finding[] = [];
  for (const selected of functions) {
    const problem = problemOf(selected);
    if (problem !== undefined)
      findings.push({
        file: selected.file,
        node: selected.fn,
        element: selected.element,
        problem,
      });
  }

  return {
    examined: functions.length,
    findings,
  };
}

////////////////////////////////////////////////////////////////////////////////
// Functions
////////////////////////////////////////////////////////////////////////////////

export type FunctionVisibilityOptions = {
  readonly functions: FunctionSelector;
  readonly allowed: readonly Visibility[];
};

function _functionVisibility(project: Project, options: FunctionVisibilityOptions): RuleResult {
  return _judgeFunctions(_functions(project, options.functions), ({ fn }: SelectedFunction) =>
    options.allowed.includes(fn.visibility) ? undefined : `is ${fn.visibility}, not ${options.allowed.join(' or ')}`,
  );
}

export type UnderscoreIsPrivateOptions = {
  readonly functions: FunctionSelector;
};

function _underscoreIsPrivate(project: Project, options: UnderscoreIsPrivateOptions): RuleResult {
  return _judgeFunctions(_functions(project, options.functions), ({ fn }: SelectedFunction) => {
    const isHook = fn.virtual || fn.overrides !== undefined;

    return fn.name.startsWith('_') && fn.visibility !== 'private' && !isHook
      ? `starts with \`_\` and is ${fn.visibility}, not private`
      : undefined;
  });
}

export type RequiredModifierOptions = {
  readonly functions: FunctionSelector;
  /** One of them is enough. */
  readonly modifiers: readonly string[];
};

function _requiredModifier(project: Project, options: RequiredModifierOptions): RuleResult {
  // Solidity refuses a modifier on a function without a body, as in an interface.
  const functions = _functions(project, options.functions).filter(({ fn }: SelectedFunction) => fn.body);

  return _judgeFunctions(functions, ({ fn }: SelectedFunction) =>
    fn.modifiers.some(({ modifierName }: ModifierInvocation) => options.modifiers.includes(modifierName.name))
      ? undefined
      : `has no modifier among: ${options.modifiers.join(', ')}`,
  );
}

export type ForbiddenTypeOptions = {
  readonly functions: FunctionSelector;
  /** Tested on the type of each parameter and each returned value. */
  readonly type: RegExp;
};

function _forbiddenType(project: Project, options: ForbiddenTypeOptions): RuleResult {
  return _judgeFunctions(_functions(project, options.functions), ({ fn }: SelectedFunction) => {
    const used = [...fn.parameters.parameters, ...fn.returnParameters.parameters]
      .map(typeName)
      .find((type: string) => options.type.test(type));

    return used === undefined ? undefined : `takes or returns \`${used}\``;
  });
}

export type FunctionShapeOptions = {
  readonly functions: FunctionSelector;
  readonly visibility: Visibility;
  readonly virtual: boolean;
  readonly emptyBody: boolean;
};

function _functionShape(project: Project, options: FunctionShapeOptions): RuleResult {
  return _judgeFunctions(_functions(project, options.functions), ({ fn }: SelectedFunction) => {
    const isEmpty = fn.body?.statements.length === 0;
    if (fn.visibility !== options.visibility) return `is ${fn.visibility}, not ${options.visibility}`;
    if (fn.virtual !== options.virtual) return options.virtual ? 'is not virtual' : 'is virtual';
    if (isEmpty !== options.emptyBody) return options.emptyBody ? 'has a body that is not empty' : 'has an empty body';

    return undefined;
  });
}

export type ParameterNameOptions = {
  readonly functions: FunctionSelector;
  /** Only the parameters of these types are judged. */
  readonly type: RegExp;
  readonly name: RegExp;
};

function _parameterName(project: Project, options: ParameterNameOptions): RuleResult {
  const findings: Finding[] = [];
  let examined = 0;
  for (const { file, fn, element } of _functions(project, options.functions)) {
    for (const parameter of fn.parameters.parameters) {
      const type = typeName(parameter);
      if (!options.type.test(type)) continue;

      examined += 1;
      if (!options.name.test(parameter.name))
        findings.push({
          file,
          node: parameter,
          element: `${element} ${parameter.name}`,
          problem: `the ${type} parameter is named \`${parameter.name}\`, not ${String(options.name)}`,
        });
    }
  }

  return {
    examined,
    findings,
  };
}

export type RequireMessageOptions = {
  readonly functions: FunctionSelector;
  /** What the text must match, for a `require` of this contract. */
  readonly format: (contractName: string) => RegExp;
};

function _requireMessage(project: Project, options: RequireMessageOptions): RuleResult {
  const findings: Finding[] = [];
  let examined = 0;
  for (const { file, contract, fn, element } of _functions(project, options.functions)) {
    for (const call of [...walk(fn)].filter(isCall)) {
      const message = call.arguments[1];
      if (call.expression.name !== 'require' || !isText(message)) continue;

      examined += 1;
      const format = options.format(contract.name);
      if (!format.test(message.value))
        findings.push({
          file,
          node: call,
          element,
          problem: `the message "${message.value}" does not match ${String(format)}`,
        });
    }
  }

  return {
    examined,
    findings,
  };
}

////////////////////////////////////////////////////////////////////////////////
// Contracts
////////////////////////////////////////////////////////////////////////////////

export type NoStateVariableOptions = {
  readonly contracts: ContractSelector;
};

function _noStateVariable(project: Project, options: NoStateVariableOptions): RuleResult {
  const contracts = _contracts(project, options.contracts);

  return {
    examined: contracts.length,
    findings: contracts.flatMap(({ file, contract }: SelectedContract) =>
      contract.nodes
        .filter(isVariable)
        .filter(({ mutability }: VariableDeclaration) => mutability === 'mutable')
        .map((variable: VariableDeclaration) => ({
          file,
          node: variable,
          element: `${contract.name}.${variable.name}`,
          problem: 'is a state variable',
        })),
    ),
  };
}

export type RequiredConstantOptions = {
  readonly contracts: ContractSelector;
  /** A public constant, in the contract or in one that it inherits. */
  readonly constant: string;
};

function _requiredConstant(project: Project, options: RequiredConstantOptions): RuleResult {
  const contracts = _contracts(project, options.contracts);
  const declares = (contract: ContractDefinition): boolean =>
    contract.nodes
      .filter(isVariable)
      .some(
        ({ name, constant, visibility }: VariableDeclaration) =>
          name === options.constant && constant && visibility === 'public',
      );

  return {
    examined: contracts.length,
    findings: contracts
      .filter(({ contract }: SelectedContract) => ![contract, ..._basesOf(project, contract)].some(declares))
      .map(({ file, contract }: SelectedContract) => ({
        file,
        node: contract,
        element: contract.name,
        problem: `has no public constant \`${options.constant}\``,
      })),
  };
}

export type OverrideCallsSuperOptions = {
  readonly contracts: ContractSelector;
};

function _overrideCallsSuper(project: Project, options: OverrideCallsSuperOptions): RuleResult {
  const overridesCode = ({ fn }: SelectedFunction): boolean =>
    (fn.baseFunctions ?? []).some((id: number) => {
      const base = project.nodeOf(id);
      if (!isFunction(base)) throw new Error(`${fn.name} overrides a ${base.nodeType}, not a function.`);

      return base.body !== undefined;
    });
  const callsSuper = (fn: FunctionDefinition): boolean =>
    [...walk(fn)]
      .filter(isMemberAccess)
      .some(({ expression, memberName }: MemberAccess) => expression.name === 'super' && memberName === fn.name);

  return _judgeFunctions(
    _contracts(project, options.contracts).flatMap(_functionsOf).filter(overridesCode),
    ({ fn }: SelectedFunction) =>
      callsSuper(fn) ? undefined : `overrides a function and never calls \`super.${fn.name}\``,
  );
}

export type ConstructorCallsOptions = {
  /** Only those that can be deployed are judged: no abstract contract, interface or library. */
  readonly contracts: ContractSelector;
  readonly function: string;
};

function _constructorCalls(project: Project, options: ConstructorCallsOptions): RuleResult {
  const contracts = _contracts(project, options.contracts).filter(
    ({ contract }: SelectedContract) => !contract.abstract && contract.contractKind === 'contract',
  );
  const calls = (contract: ContractDefinition): boolean =>
    contract.nodes
      .filter(isFunction)
      .filter(({ kind }: FunctionDefinition) => kind === 'constructor')
      .flatMap((fn: FunctionDefinition) => fn.body?.statements ?? [])
      // Only a direct statement: inside an `if`, the call may not run.
      .some((statement: AstNode) => {
        const { expression } = statement as AstNode & { readonly expression?: AstNode };

        return expression !== undefined && isCall(expression) && expression.expression.name === options.function;
      });

  return {
    examined: contracts.length,
    findings: contracts
      .filter(({ contract }: SelectedContract) => ![contract, ..._basesOf(project, contract)].some(calls))
      .map(({ file, contract }: SelectedContract) => ({
        file,
        node: contract,
        element: contract.name,
        problem: `has no constructor that calls \`${options.function}()\``,
      })),
  };
}

export type StorageLocationOptions = {
  readonly contracts: ContractSelector;
};

/**
 * ERC-7201: a struct that says `@custom:storage-location erc7201:<name>` is stored at an address made from its name.
 */
function _storageLocation(project: Project, options: StorageLocationOptions): RuleResult {
  const structs = _contracts(project, options.contracts).flatMap(({ file, contract }: SelectedContract) =>
    contract.nodes.filter(isStruct).flatMap((struct: StructDefinition) => {
      const name = /@custom:storage-location erc7201:(\S+)/.exec(struct.documentation?.text ?? '')?.[1];

      return name === undefined
        ? []
        : [
            {
              file,
              contract,
              struct,
              name,
            },
          ];
    }),
  );
  const seen = new Set<string>();
  const findings: Finding[] = [];
  for (const { file, contract, struct, name } of structs) {
    const location = execFileSync('cast', ['index-erc7201', name], { encoding: 'utf8' }).trim();
    const declared = contract.nodes
      .filter(isVariable)
      .filter(({ constant }: VariableDeclaration) => constant)
      .some(
        ({ value }: VariableDeclaration) => (value as Partial<Literal> | undefined)?.value?.toLowerCase() === location,
      );
    const finding = {
      file,
      node: struct,
      element: `${contract.name}.${struct.name}`,
    };
    if (!declared)
      findings.push({
        ...finding,
        problem: `is at ${location}, from its name \`${name}\`, and no constant of the contract has this value`,
      });
    if (seen.has(name))
      findings.push({
        ...finding,
        problem: `has the same name as another struct, \`${name}\`, so both are at the same place`,
      });
    seen.add(name);
  }

  return {
    examined: structs.length,
    findings,
  };
}

////////////////////////////////////////////////////////////////////////////////
// Files
////////////////////////////////////////////////////////////////////////////////

export type ImportBoundaryOptions = {
  readonly files: RegExp;
  /** The only paths that these files may import, relative to the project. */
  readonly allowed: RegExp;
};

function _importBoundary(project: Project, options: ImportBoundaryOptions): RuleResult {
  const findings: Finding[] = [];
  let examined = 0;
  for (const file of project.files.filter(({ path }: SourceFile) => options.files.test(path))) {
    for (const node of file.tree.nodes.filter(isImport)) {
      examined += 1;
      const target = relative(project.root, `/${node.absolutePath}`);
      if (!options.allowed.test(target))
        findings.push({
          file,
          node,
          element: `${file.path} -> ${target}`,
          problem: `may import only ${String(options.allowed)}`,
        });
    }
  }

  return {
    examined,
    findings,
  };
}

////////////////////////////////////////////////////////////////////////////////

/** The general rules. What concerns one project goes in the options of its config, never here. */
export const RULES = {
  'constructor-calls': _constructorCalls,
  'forbidden-type': _forbiddenType,
  'function-shape': _functionShape,
  'function-visibility': _functionVisibility,
  'import-boundary': _importBoundary,
  'no-state-variable': _noStateVariable,
  'override-calls-super': _overrideCallsSuper,
  'parameter-name': _parameterName,
  'require-message': _requireMessage,
  'required-constant': _requiredConstant,
  'required-modifier': _requiredModifier,
  'storage-location': _storageLocation,
  'underscore-is-private': _underscoreIsPrivate,
} as const;

export type RuleName = keyof typeof RULES;
export type RuleOptions<Name extends RuleName> = Parameters<(typeof RULES)[Name]>[1];
