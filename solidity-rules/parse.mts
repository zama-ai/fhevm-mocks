import type { AstNode, ContractDefinition, FunctionDefinition, VariableDeclaration } from './ast.mts';
import { spawnSync } from 'node:child_process';
import { isContract, isFunction } from './ast.mts';
import { solcBinary } from './project.mts';

export type Declaration = {
  /** `f`, or `C.f` for a member of `C`. */
  readonly name: string;
  /** The name with the types of the parameters, for a function: `C.f(uint256,bytes)`. */
  readonly signature: string;
  /** The source of the declaration, without the comments above it. */
  readonly text: string;
};

type ParseOutput = {
  readonly errors?: ReadonlyArray<{
    readonly severity: string;
    readonly formattedMessage: string;
  }>;
  readonly sources?: Readonly<Record<string, { readonly ast?: AstNode & { readonly nodes: readonly AstNode[] } }>>;
};

type Named = AstNode & { readonly name?: string };

/**
 * The declarations of one Solidity source and of its contracts. It reads no import, so it works on any file, such as
 * a test, whatever the project that holds it.
 */
export function solidityDeclarations(source: string, solc: string): Declaration[] {
  const input = {
    language: 'Solidity',
    sources: { source: { content: source } },
    settings: {
      stopAfter: 'parsing',
      outputSelection: { '*': { '': ['ast'] } },
    },
  };
  const { stdout, stderr } = spawnSync(solcBinary(solc), ['--standard-json'], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    maxBuffer: 2 ** 30,
  });
  if (!stdout) throw new Error(`solc wrote nothing. ${stderr}`);

  const output = JSON.parse(stdout) as ParseOutput;
  const error = output.errors?.find(({ severity }: { readonly severity: string }) => severity === 'error');
  const tree = output.sources?.['source']?.ast;
  if (error !== undefined || tree === undefined)
    throw new Error(`solc ${solc} cannot read this file: ${error?.formattedMessage ?? 'no syntax tree'}`);

  const bytes = Buffer.from(source);
  const textOf = (node: AstNode): string => {
    const [start = 0, length = 0] = node.src.split(':').map(Number);

    return bytes.subarray(start, start + length).toString();
  };
  const declare = (node: Named, prefix: string): Declaration[] => {
    const name = prefix + _nameOf(node);
    if (name === prefix) return [];

    return [
      {
        name,
        signature: isFunction(node) ? `${name}(${_parameterTypes(node, textOf)})` : name,
        text: textOf(node),
      },
    ];
  };

  return tree.nodes.flatMap((node: AstNode) => [
    ...declare(node, ''),
    ...(isContract(node) ? _members(node).flatMap((member: AstNode) => declare(member, `${node.name}.`)) : []),
  ]);
}

const _members = (contract: ContractDefinition): readonly AstNode[] => contract.nodes;

function _nameOf(node: Named): string {
  if (isFunction(node) && node.kind !== 'function' && node.kind !== 'freeFunction') return node.kind;

  return node.name ?? '';
}

function _parameterTypes(fn: FunctionDefinition, textOf: (node: AstNode) => string): string {
  return fn.parameters.parameters
    .map((parameter: VariableDeclaration) => {
      const { typeName } = parameter as VariableDeclaration & { readonly typeName: AstNode };

      return textOf(typeName).replace(/\s+/g, '');
    })
    .join(',');
}
