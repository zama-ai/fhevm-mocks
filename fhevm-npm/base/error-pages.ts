import type { Dirent } from 'node:fs';
import type { AstNode, ApiOfSourceUnitInput } from './forge-std-api.ts';
import type { ReferenceValue } from './forge-std-doc.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import {
  childNodes,
  documentationText,
  lineFinder,
  natSpecOf,
  offsetOf,
  rangeOf,
  sourceUnitAst,
  typeStringOf,
} from './forge-std-api.ts';

////////////////////////////////////////////////////////////////////////////////
// The error pages of @fhevm/forge
////////////////////////////////////////////////////////////////////////////////

// Two generated pages list the errors that a test of `@fhevm/forge` can face: the errors of the package, and the
// errors of the host contracts that its stack deploys. Every name, signature and sentence of an error comes from the
// sources, through the compiler's AST: the declaration and its NatSpec. Nothing about an error is written by hand.
//
// The page of the package reads its reference instead: every error of a public file of `@fhevm/forge` carries only
// its `@custom:api` tag, and its doc lives in its reference file (FR-44). An error of a private file, as in
// `_private/` or `_host/`, carries no promise from one version to the next, and is never documented.

/** A Solidity source read for its errors, relative to the project that compiles it. */
export type ErrorSourceGroup = {
  /** The forge project that compiles the sources, relative to the workspace root. */
  readonly project: string;
  /** The sources, relative to the project. */
  readonly sources: readonly string[];
};

export type ErrorPageSpec = {
  /** The page, relative to the workspace root. */
  readonly page: string;
  readonly title: string;
  /** What the page lists, above the errors. Never the text of an error. */
  readonly intro: string;
  /** Read the errors from the NatSpec of these sources. */
  readonly errors?: ErrorSourceGroup;
  /** Or from the error files of this reference folder, relative to the workspace root. */
  readonly reference?: string;
};

const FORGE_STD = 'foundry/forge-fhevm-std';
const DOCS_REFERENCE = `${FORGE_STD}/docs/reference`;
/**
 * The host generation that `@fhevm/forge` runs on: `npm-manifest.json#generations`, current.
 */
export function currentHostGeneration(workspaceRoot: string): string {
  const manifest = JSON.parse(readFileSync(join(workspaceRoot, 'npm-manifest.json'), 'utf8')) as {
    readonly generations?: Readonly<Record<string, { readonly current?: string }>>;
  };
  const current = manifest.generations?.['host-contracts-cleartext']?.current;
  if (current === undefined) throw new Error('npm-manifest.json names no current host-contracts-cleartext generation');

  return current.replace(/^\.\//, '');
}

/**
 * The two pages, with the sources each one reads.
 */
export function errorPageSpecs(workspaceRoot: string): readonly ErrorPageSpec[] {
  const host = currentHostGeneration(workspaceRoot);
  const hostSrc = join(workspaceRoot, host, 'pkg', 'src');

  return [
    {
      page: `${DOCS_REFERENCE}/errors.md`,
      title: 'Errors of @fhevm/forge',
      intro:
        'The custom errors of the public API of `@fhevm/forge`, from its reference. The errors of the FHEVM contracts ' +
        'are on [Errors of the host contracts](host-contract-errors.md).',
      reference: `${FORGE_STD}/reference`,
    },
    {
      page: `${DOCS_REFERENCE}/host-contract-errors.md`,
      title: 'Errors of the host contracts',
      intro:
        'The errors of the FHEVM contracts that the stack of `@fhevm/forge` deploys: the contracts of the protocol, ' +
        'then the cleartext layer that replaces the coprocessors and the KMS. A test meets them when a contract ' +
        'under test, or an SDK function, calls these contracts. The errors of `@fhevm/forge` itself are on ' +
        '[Errors of @fhevm/forge](errors.md).',
      errors: {
        project: host,
        sources: [
          ...['ACL', 'FHEVMExecutor', 'InputVerifier', 'KMSVerifier', 'HCULimit'].map(
            (name: string) => `pkg/src/contracts/${name}.sol`,
          ),
          ..._solidityFiles(join(hostSrc, 'cleartext'), { recursive: true }).map((file: string) =>
            relative(join(workspaceRoot, host), file),
          ),
        ],
      },
    },
  ];
}

function _solidityFiles(directory: string, options: { readonly recursive: boolean }): readonly string[] {
  if (!existsSync(directory)) return [];

  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry: Dirent<string>) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return options.recursive ? _solidityFiles(path, options) : [];
      return entry.name.endsWith('.sol') ? [path] : [];
    })
    .sort();
}

////////////////////////////////////////////////////////////////////////////////
// From an AST
////////////////////////////////////////////////////////////////////////////////

export type ErrorParameter = {
  readonly name: string;
  readonly type: string;
};

/** One `error X(...)` declaration. */
export type DeclaredError = {
  readonly name: string;
  /** The contract or library that declares the error, or undefined for a file-level error. */
  readonly container?: string;
  readonly source: string;
  readonly line: number;
  /** The declaration as the source writes it, on one line: `error ACLNotAllowed(bytes32 handle, address account)`. */
  readonly declaration: string;
  readonly parameters: readonly ErrorParameter[];
  readonly notice?: string;
  /** More text, after the notice: Markdown, shown as it is. */
  readonly details?: string;
  /** The flags of the error, ids of `reference/flags.json`, each linked to its section of `flags.md`. */
  readonly flags?: readonly string[];
  readonly params: Readonly<Record<string, string>>;
};

export type SourceErrors = { readonly errors: readonly DeclaredError[] };

export type ErrorsOfSourceUnitInput = {
  readonly ast: unknown;
  readonly sourcePath: string;
  readonly sourceText: string;
};

/**
 * The errors that a source declares, at file level and in its contracts.
 */
export function errorsOfSourceUnit(input: ErrorsOfSourceUnitInput): SourceErrors {
  const lineOf = lineFinder(input.sourceText);
  const bytes = Buffer.from(input.sourceText, 'utf8');
  const errors: DeclaredError[] = [];

  const isError = (node: AstNode) => node.nodeType === 'ErrorDefinition';
  for (const node of childNodes(input.ast).filter(isError))
    errors.push(
      _errorOf({
        node,
        container: undefined,
        input,
        lineOf,
        bytes,
      }),
    );
  for (const contract of childNodes(input.ast).filter((node: AstNode) => node.nodeType === 'ContractDefinition')) {
    const container = String(contract['name']);
    for (const node of childNodes(contract).filter(isError)) {
      errors.push(
        _errorOf({
          node,
          container,
          input,
          lineOf,
          bytes,
        }),
      );
    }
  }

  return { errors };
}

type ErrorOfParameters = {
  readonly node: AstNode;
  readonly container: string | undefined;
  readonly input: ErrorsOfSourceUnitInput;
  readonly lineOf: (offset: number) => number;
  readonly bytes: Buffer;
};

function _errorOf(params: ErrorOfParameters): DeclaredError {
  const { node, container, input, lineOf, bytes } = params;

  const natspec = natSpecOf(documentationText(node));
  const list = node['parameters'];
  const parameters = typeof list === 'object' && list !== null ? (list as AstNode)['parameters'] : undefined;

  return {
    name: String(node['name']),
    ...(container === undefined ? {} : { container }),
    source: input.sourcePath,
    line: lineOf(offsetOf(node['src'])),
    declaration: _oneLine(_sliceOf(bytes, node['src'])).replace(/;$/, ''),
    parameters: (Array.isArray(parameters) ? (parameters as AstNode[]) : []).map((parameter: AstNode) => ({
      name: String(parameter['name']),
      type: typeStringOf(parameter),
    })),
    ...(natspec.notice === undefined ? {} : { notice: natspec.notice }),
    params: natspec.params ?? {},
  };
}

/**
 * A paragraph, wrapped at 120 characters, as the pages of the repository are.
 */
function _wrap(text: string, width = 120): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter((part: string) => part !== '')) {
    if (line !== '' && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === '' ? word : `${line} ${word}`;
    }
  }
  if (line !== '') lines.push(line);

  return lines.join('\n');
}

function _sliceOf(bytes: Buffer, src: unknown): string {
  const [start, end] = rangeOf(src);
  return bytes.subarray(start, end).toString('utf8');
}

function _oneLine(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/,\s*\)/g, ')')
    .trim();
}

////////////////////////////////////////////////////////////////////////////////
// What is wrong
////////////////////////////////////////////////////////////////////////////////

/**
 * An error with no `@notice`. A parameter with no `@param` is shown with its type only: the upstream contracts, which
 * this repository mirrors and never edits, miss a few.
 */
export function errorViolations(input: SourceErrors): readonly string[] {
  const violations: string[] = [];
  for (const error of input.errors) {
    const where = `${error.source}:${String(error.line)} error ${error.name}`;
    if (error.notice === undefined) {
      violations.push(`${where} has no NatSpec @notice: say when the error is raised, with /// @notice`);
    }
  }

  return violations;
}

////////////////////////////////////////////////////////////////////////////////
// The page
////////////////////////////////////////////////////////////////////////////////

const GENERATED_NOTE =
  '<!-- Generated by `fhevm-npm sync error-pages` from the NatSpec of the sources. Never edit this page: edit the ' +
  'NatSpec,\nthen run `make generate`. -->';

/**
 * The page: the title, the intro, then the errors, by the contract that declares them.
 */
export function renderErrorPage(input: {
  readonly spec: Pick<ErrorPageSpec, 'title' | 'intro'>;
  readonly errors: readonly DeclaredError[];
}): string {
  const out: string[] = [`# ${input.spec.title}`, '', GENERATED_NOTE, '', _wrap(input.spec.intro), ''];

  const byContainer = new Map<string, DeclaredError[]>();
  for (const error of input.errors) {
    const key = `${error.container ?? '(file level)'}\u0000${error.source}`;
    byContainer.set(key, [...(byContainer.get(key) ?? []), error]);
  }
  for (const [key, errors] of byContainer) {
    const [container = '', source = ''] = key.split('\u0000');
    out.push(`## ${container}`, '', `Declared in \`${source}\`.`, '');
    for (const error of errors) {
      out.push(
        `### ${error.name}`,
        '',
        '```solidity',
        `${error.declaration};`,
        '```',
        '',
        _wrap(error.notice ?? ''),
        '',
        ...(error.details === undefined || error.details.trim() === '' ? [] : [error.details.trim(), '']),
        ...(error.flags === undefined || error.flags.length === 0
          ? []
          : [`Flags: ${error.flags.map((flag: string) => `[\`${flag}\`](flags.md#${flag})`).join(', ')}.`, '']),
      );
      if (error.parameters.length > 0) {
        out.push('| Parameter | Description |', '| --- | --- |');
        for (const parameter of error.parameters) {
          out.push(`| \`${parameter.name}\` | ${(error.params[parameter.name] ?? '').replace(/\|/g, '\\|')} |`);
        }
        out.push('');
      }
    }
  }

  return `${out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()}\n`;
}

////////////////////////////////////////////////////////////////////////////////
// From the workspace
////////////////////////////////////////////////////////////////////////////////

export type SyncErrorPagesResult = {
  readonly changed: readonly string[];
  readonly violations: readonly string[];
};

/**
 * Writes, or with `check` compares, the error pages.
 */
export function syncErrorPages(input: {
  readonly workspaceRoot: string;
  readonly check: boolean;
}): SyncErrorPagesResult {
  const changed: string[] = [];
  const violations: string[] = [];

  for (const spec of errorPageSpecs(input.workspaceRoot)) {
    const read = _readErrors(input.workspaceRoot, spec);
    violations.push(...read.violations);
    const content = renderErrorPage({
      spec,
      errors: read.errors,
    });
    const path = join(input.workspaceRoot, spec.page);
    const current = existsSync(path) ? readFileSync(path, 'utf8') : undefined;
    if (current === content) continue;
    if (input.check) {
      violations.push(`${spec.page} is not the generated page: run 'fhevm-npm sync error-pages'`);
    } else {
      writeFileSync(path, content);
      changed.push(spec.page);
    }
  }

  return {
    changed,
    violations,
  };
}

function _readErrors(
  workspaceRoot: string,
  spec: ErrorPageSpec,
): SourceErrors & { readonly violations: readonly string[] } {
  if (spec.reference !== undefined)
    return {
      errors: _referenceErrors(join(workspaceRoot, spec.reference)),
      violations: [],
    };
  const errors: DeclaredError[] = [];
  if (spec.errors !== undefined) {
    _withAsts(workspaceRoot, spec.errors, (read: ApiOfSourceUnitInput) => {
      errors.push(...errorsOfSourceUnit(read).errors);
    });
  }

  return {
    errors,
    violations: errorViolations({ errors }),
  };
}

/**
 * Builds the sources with their AST into a temporary directory, then hands each one over, in order.
 */
function _withAsts(
  workspaceRoot: string,
  group: ErrorSourceGroup,
  each: (read: { readonly ast: unknown; readonly sourcePath: string; readonly sourceText: string }) => void,
): void {
  const project = join(workspaceRoot, group.project);
  const scratch = mkdtempSync(join(tmpdir(), 'error-pages-'));
  const out = join(scratch, 'out');
  try {
    // The lint notes of `forge build` are not about the errors: shown only when the build fails.
    execFileSync('forge', ['build', ...group.sources, '--ast', '--out', out, '--cache-path', join(scratch, 'cache')], {
      cwd: project,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    for (const sourcePath of group.sources) {
      each({
        ast: sourceUnitAst(out, sourcePath),
        sourcePath: `${group.project}/${sourcePath}`,
        sourceText: readFileSync(join(project, sourcePath), 'utf8'),
      });
    }
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true,
    });
  }
}

type ReferenceErrorFile = {
  readonly id: string;
  readonly api: {
    readonly kind?: string;
    readonly contract: string;
    readonly source: string;
    readonly name: string;
    readonly parameters: readonly {
      readonly name: string;
      readonly type: string;
      readonly description: string;
    }[];
  };
  readonly doc: {
    readonly summary: string;
    readonly description: string;
    readonly flags?: readonly string[];
  };
};

/**
 * The errors of a reference folder: each `<group>/<Name>.json` whose api is of kind `error`, by group then name. The
 * reference check (FR-44) holds each file equal to its source, so this reads the files as they are.
 */
function _referenceErrors(referenceDirectory: string): readonly DeclaredError[] {
  if (!existsSync(referenceDirectory)) return [];
  const files: ReferenceErrorFile[] = [];
  for (const group of readdirSync(referenceDirectory, { withFileTypes: true }).filter((entry: Dirent<string>) =>
    entry.isDirectory(),
  )) {
    for (const name of readdirSync(join(referenceDirectory, group.name)).filter((file: string) =>
      file.endsWith('.json'),
    )) {
      const file = JSON.parse(readFileSync(join(referenceDirectory, group.name, name), 'utf8')) as ReferenceErrorFile;
      if (file.api.kind === 'error') files.push(file);
    }
  }

  return files
    .sort((a: ReferenceErrorFile, b: ReferenceErrorFile) => a.id.localeCompare(b.id))
    .map(({ api, doc }: ReferenceErrorFile) => ({
      name: api.name,
      container: api.contract,
      source: api.source,
      line: 0,
      declaration: `error ${api.name}(${api.parameters.map((value: ReferenceValue) => `${value.type} ${value.name}`.trim()).join(', ')})`,
      parameters: api.parameters.map(({ name, type }: ReferenceValue) => ({
        name,
        type,
      })),
      ...(doc.summary.trim() === '' ? {} : { notice: doc.summary }),
      ...(doc.description.trim() === '' ? {} : { details: doc.description }),
      ...(doc.flags === undefined || doc.flags.length === 0 ? {} : { flags: doc.flags }),
      params: Object.fromEntries(
        api.parameters
          .filter((value: ReferenceValue) => value.description !== '')
          .map((value: ReferenceValue) => [value.name, value.description]),
      ),
    }));
}
