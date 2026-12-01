import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

////////////////////////////////////////////////////////////////////////////////
// What the listing reads
////////////////////////////////////////////////////////////////////////////////
// forge-fhevm-std is a set of abstract contracts that a test inherits. Each one groups the functions of
// one action, such as encrypting, and its API is the functions it declares that a test can call:
// `public`, `external` and `internal`. A `private` function is not API, and the `_` prefix is kept for
// private functions only. An ABI lists only `public` and `external` functions, so the listing reads the
// compiler's AST instead.

/** The package, relative to the workspace root. */
export const FORGE_STD_PACKAGE = 'foundry/forge-fhevm-std';

/** The sources whose contracts the listing reads, relative to the package. */
export const FORGE_STD_API_SOURCES: readonly string[] = ['pkg/src/StdFhevmEncrypt.sol'];

export type ApiParameter = { readonly name: string; readonly type: string };

export type ApiFunction = {
  readonly name: string;
  /** The name and the parameter types, as the source gives them: `encryptBool(bool,address,address)`. */
  readonly signature: string;
  readonly visibility: string;
  readonly stateMutability: string;
  readonly parameters: readonly ApiParameter[];
  readonly returns: readonly ApiParameter[];
  /** The line of the function in its source, from 1. */
  readonly line: number;
};

export type ApiContract = {
  readonly name: string;
  readonly source: string;
  readonly abstract: boolean;
  readonly functions: readonly ApiFunction[];
};

export type SourceApi = {
  readonly contracts: readonly ApiContract[];
  /** One line for each API function named with the `_` prefix. */
  readonly violations: readonly string[];
};

////////////////////////////////////////////////////////////////////////////////
// From an AST
////////////////////////////////////////////////////////////////////////////////

type AstNode = { readonly nodeType?: unknown; readonly [key: string]: unknown };

const API_VISIBILITIES = new Set(['public', 'external', 'internal']);

export type ApiOfSourceUnitInput = {
  /** The `ast` of a forge artifact: a `SourceUnit`. */
  readonly ast: unknown;
  readonly sourcePath: string;
  /** The text of the source, to turn the byte offsets of the AST into lines. */
  readonly sourceText: string;
};

/** The API of the contracts that a source unit declares, and the API functions named like private ones. */
export function apiOfSourceUnit(input: ApiOfSourceUnitInput): SourceApi {
  const lineOf = lineFinder(input.sourceText);
  const contracts: ApiContract[] = [];
  const violations: string[] = [];

  for (const contract of childNodes(input.ast).filter((node) => node.nodeType === 'ContractDefinition')) {
    const contractName = String(contract['name']);
    const functions: ApiFunction[] = [];

    for (const node of childNodes(contract).filter(isPlainFunction)) {
      const visibility = String(node['visibility']);
      if (!API_VISIBILITIES.has(visibility)) continue;

      const apiFunction = functionOf(node, lineOf);
      functions.push(apiFunction);

      if (apiFunction.name.startsWith('_')) {
        violations.push(
          `${input.sourcePath}:${String(apiFunction.line)} ${contractName}.${apiFunction.name} is ${visibility} and ` +
            'starts with "_": the prefix is for private functions only',
        );
      }
    }

    contracts.push({ name: contractName, source: input.sourcePath, abstract: contract['abstract'] === true, functions });
  }

  return { contracts, violations };
}

function childNodes(node: unknown): readonly AstNode[] {
  if (typeof node !== 'object' || node === null) return [];
  const nodes = (node as AstNode)['nodes'];

  return Array.isArray(nodes) ? (nodes as AstNode[]) : [];
}

/** A function, not a constructor, a fallback, a receive function or a modifier. */
function isPlainFunction(node: AstNode): boolean {
  return node.nodeType === 'FunctionDefinition' && node['kind'] === 'function';
}

function functionOf(node: AstNode, lineOf: (offset: number) => number): ApiFunction {
  const name = String(node['name']);
  const parameters = parametersOf(node['parameters']);

  return {
    name,
    signature: `${name}(${parameters.map((parameter) => parameter.type).join(',')})`,
    visibility: String(node['visibility']),
    stateMutability: String(node['stateMutability']),
    parameters,
    returns: parametersOf(node['returnParameters']),
    line: lineOf(offsetOf(node['src'])),
  };
}

function parametersOf(list: unknown): readonly ApiParameter[] {
  if (typeof list !== 'object' || list === null) return [];
  const parameters = (list as AstNode)['parameters'];
  if (!Array.isArray(parameters)) return [];

  return (parameters as AstNode[]).map((parameter) => ({
    name: String(parameter['name']),
    type: String((parameter['typeDescriptions'] as AstNode | undefined)?.['typeString']),
  }));
}

/** The start of `src`, which the AST writes as `start:length:file`. */
function offsetOf(src: unknown): number {
  return Number(String(src).split(':')[0]);
}

/**
 * The line of a byte offset. The AST counts bytes, so the text is read as UTF-8 bytes, and the lines
 * are counted on those.
 */
function lineFinder(sourceText: string): (offset: number) => number {
  const bytes = Buffer.from(sourceText, 'utf8');

  return (offset) => {
    let line = 1;
    for (let index = 0; index < offset && index < bytes.length; index++) if (bytes[index] === 0x0a) line++;
    return line;
  };
}

////////////////////////////////////////////////////////////////////////////////
// From the package
////////////////////////////////////////////////////////////////////////////////

export type ForgeStdApi = {
  readonly package: string;
  readonly contracts: readonly ApiContract[];
  readonly violations: readonly string[];
};

/**
 * Builds the API sources of forge-fhevm-std with their AST, into a temporary directory so that the
 * package's own `out/` and `cache/` are left as they are, and lists their API.
 */
export function forgeStdApi(workspaceRoot: string): ForgeStdApi {
  const packageDirectory = join(workspaceRoot, FORGE_STD_PACKAGE);
  const scratch = mkdtempSync(join(tmpdir(), 'forge-std-api-'));
  const outDirectory = join(scratch, 'out');

  try {
    execFileSync(
      'forge',
      [
        'build',
        ...FORGE_STD_API_SOURCES,
        '--ast',
        '--out',
        outDirectory,
        '--cache-path',
        join(scratch, 'cache'),
      ],
      { cwd: packageDirectory, stdio: ['ignore', 'ignore', 'inherit'] },
    );

    const contracts: ApiContract[] = [];
    const violations: string[] = [];

    for (const sourcePath of FORGE_STD_API_SOURCES) {
      const api = apiOfSourceUnit({
        ast: sourceUnitAst(outDirectory, sourcePath),
        sourcePath,
        sourceText: readFileSync(join(packageDirectory, sourcePath), 'utf8'),
      });
      contracts.push(...api.contracts);
      violations.push(...api.violations);
    }

    return { package: FORGE_STD_PACKAGE, contracts, violations };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The AST of a source, from any artifact forge wrote for it: each one holds the whole source unit. */
function sourceUnitAst(outDirectory: string, sourcePath: string): unknown {
  const artifactDirectory = join(outDirectory, basename(sourcePath));
  const artifact = readdirSync(artifactDirectory)
    .filter((file) => file.endsWith('.json'))
    .sort()[0];

  if (artifact === undefined) throw new Error(`forge wrote no artifact for ${sourcePath} in ${artifactDirectory}.`);

  const ast = (JSON.parse(readFileSync(join(artifactDirectory, artifact), 'utf8')) as { readonly ast?: unknown }).ast;
  if (ast === undefined) throw new Error(`The artifact ${artifact} of ${sourcePath} holds no AST.`);

  return ast;
}
