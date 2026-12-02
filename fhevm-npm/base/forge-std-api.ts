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
export const FORGE_STD_API_SOURCES: readonly string[] = [
  'pkg/src/StdFhevmEncrypt.sol',
  // The types the encrypt API uses, and the functions attached to EncryptedInput.
  'pkg/src/TypedValue.sol',
  'pkg/src/LibEncryptedInput.sol',
  'pkg/src/StdFhevmDecrypt.sol',
  // The type that decrypt returns, and the functions attached to it.
  'pkg/src/LibPlaintexts.sol',
  // Public decryption, which returns the same Plaintexts.
  'pkg/src/StdFhevmDecryptPublic.sol',
];

export type ApiParameter = { readonly name: string; readonly type: string };

/** The NatSpec of a function or a contract. A field is present only when the source writes it. */
export type NatSpec = {
  readonly notice?: string;
  readonly dev?: string;
  /** `@param <name> <text>`, by name. */
  readonly params?: Readonly<Record<string, string>>;
  /** `@return <text>`, in order. The text starts with the name of the value when the source names it. */
  readonly returns?: readonly string[];
};

export type ApiFunction = {
  readonly name: string;
  /** The name and the parameter types, as the source gives them: `encryptBool(bool,address,address)`. */
  readonly signature: string;
  /**
   * The header of the function as the source writes it, on one line and without its modifiers, which are
   * implementation: `function f(bytes memory b) internal returns (bytes memory out)`.
   */
  readonly declaration: string;
  readonly visibility: string;
  readonly stateMutability: string;
  readonly parameters: readonly ApiParameter[];
  readonly returns: readonly ApiParameter[];
  /** The line of the function in its source, from 1. */
  readonly line: number;
  readonly natspec: NatSpec;
  /**
   * The id of its reference file, from its `/// @custom:api <group>.<name>` tag: what marks a function
   * as published API. Absent when the function has no tag.
   */
  readonly apiTag?: string;
  /** The structs and enums its parameters and return values use, by name, sorted. Absent when none. */
  readonly usesTypes?: readonly string[];
};

/**
 * A struct or an enum a source declares, at the top level or in a contract. A type the API uses carries a
 * `/// @custom:api types.<Name>` tag, as functions do. A user-defined value type cannot: solc keeps no
 * NatSpec for one, so it is not listed.
 */
export type ApiType = {
  readonly kind: 'struct' | 'enum';
  readonly name: string;
  readonly source: string;
  readonly line: number;
  readonly apiTag?: string;
  /** A struct's fields, with their types as the compiler gives them. Empty for an enum. */
  readonly fields: readonly ApiParameter[];
  /** An enum's values. Empty for a struct. */
  readonly members: readonly string[];
};

export type ApiContract = {
  readonly name: string;
  readonly source: string;
  readonly abstract: boolean;
  readonly functions: readonly ApiFunction[];
  readonly natspec: NatSpec;
};

export type SourceApi = {
  readonly contracts: readonly ApiContract[];
  readonly types: readonly ApiType[];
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
  const sourceBytes = Buffer.from(input.sourceText, 'utf8');
  const contracts: ApiContract[] = [];
  const violations: string[] = [];
  const types: ApiType[] = [];
  const isType = (node: AstNode) => node.nodeType === 'StructDefinition' || node.nodeType === 'EnumDefinition';

  for (const node of childNodes(input.ast).filter(isType)) types.push(typeOf(node, input.sourcePath, lineOf));
  for (const contract of childNodes(input.ast).filter((node) => node.nodeType === 'ContractDefinition')) {
    for (const node of childNodes(contract).filter(isType)) types.push(typeOf(node, input.sourcePath, lineOf));
  }

  for (const contract of childNodes(input.ast).filter((node) => node.nodeType === 'ContractDefinition')) {
    const contractName = String(contract['name']);
    const functions: ApiFunction[] = [];

    for (const node of childNodes(contract).filter(isPlainFunction)) {
      const visibility = String(node['visibility']);
      if (!API_VISIBILITIES.has(visibility)) continue;

      const apiFunction = functionOf(node, lineOf, sourceBytes);
      functions.push(apiFunction);

      if (apiFunction.name.startsWith('_')) {
        violations.push(
          `${input.sourcePath}:${String(apiFunction.line)} ${contractName}.${apiFunction.name} is ${visibility} and ` +
            'starts with "_": the prefix is for private functions only',
        );
      }
    }

    contracts.push({
      name: contractName,
      source: input.sourcePath,
      abstract: contract['abstract'] === true,
      functions,
      natspec: natSpecOf(documentationText(contract)),
    });
  }

  return { contracts, types, violations };
}

function typeOf(node: AstNode, source: string, lineOf: (offset: number) => number): ApiType {
  const members = Array.isArray(node['members']) ? (node['members'] as AstNode[]) : [];
  const struct = node.nodeType === 'StructDefinition';

  return {
    kind: struct ? 'struct' : 'enum',
    name: String(node['name']),
    source,
    line: lineOf(offsetOf(node['src'])),
    ...apiTagOf(documentationText(node)),
    fields: struct ? members.map((member) => ({ name: String(member['name']), type: typeStringOf(member) })) : [],
    members: struct ? [] : members.map((member) => String(member['name'])),
  };
}

function typeStringOf(node: AstNode): string {
  const descriptions = node['typeDescriptions'];
  const typeString =
    typeof descriptions === 'object' && descriptions !== null ? (descriptions as AstNode)['typeString'] : undefined;

  return typeof typeString === 'string' ? typeString : '';
}

/** `{ usesTypes }`: the structs and enums named by the compiler's types of a function, or nothing. */
function usesTypesOf(node: AstNode): { readonly usesTypes?: readonly string[] } {
  const declarations = [node['parameters'], node['returnParameters']].flatMap((list) => {
    const parameters = typeof list === 'object' && list !== null ? (list as AstNode)['parameters'] : undefined;
    return Array.isArray(parameters) ? (parameters as AstNode[]) : [];
  });
  const names = new Set<string>();
  for (const declaration of declarations) {
    for (const match of typeStringOf(declaration).matchAll(/\b(?:struct|enum) (?:\w+\.)*(\w+)/g)) {
      if (match[1] !== undefined) names.add(match[1]);
    }
  }

  return names.size === 0 ? {} : { usesTypes: [...names].sort() };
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

function functionOf(node: AstNode, lineOf: (offset: number) => number, sourceBytes: Buffer): ApiFunction {
  const name = String(node['name']);
  const parameters = parametersOf(node['parameters'], sourceBytes);
  const signatureTypes = parametersOf(node['parameters']).map((parameter) => parameter.type);

  return {
    name,
    signature: `${name}(${signatureTypes.join(',')})`,
    declaration: declarationOf(node, sourceBytes),
    visibility: String(node['visibility']),
    stateMutability: String(node['stateMutability']),
    parameters,
    returns: parametersOf(node['returnParameters'], sourceBytes),
    line: lineOf(offsetOf(node['src'])),
    natspec: natSpecOf(documentationText(node)),
    ...apiTagOf(documentationText(node)),
    ...usesTypesOf(node),
  };
}

/** `{ apiTag }` from a `@custom:api <id>` line of a NatSpec comment, or nothing. */
function apiTagOf(text: string | undefined): { readonly apiTag?: string } {
  const tag = /^\s*@custom:api\s+(\S+)\s*$/m.exec(text ?? '')?.[1];

  return tag === undefined ? {} : { apiTag: tag };
}

/** The text of the NatSpec comment of a node, as the AST gives it, or undefined when it has none. */
function documentationText(node: AstNode): string | undefined {
  const documentation = node['documentation'];
  if (typeof documentation !== 'object' || documentation === null) return undefined;
  const text = (documentation as AstNode)['text'];

  return typeof text === 'string' ? text : undefined;
}

/**
 * Reads a NatSpec comment. Text before the first tag is the notice. A tag runs until the next one, and
 * its lines are joined with one space. Tags other than `@notice`, `@dev`, `@param` and `@return`, such
 * as `@custom:...` or `@inheritdoc`, are left out.
 */
export function natSpecOf(text: string | undefined): NatSpec {
  if (text === undefined) return {};

  const tags: { tag: string; words: string[] }[] = [{ tag: '@notice', words: [] }];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const tagged = /^(@[\w:-]+)\s*(.*)$/.exec(trimmed);
    if (tagged !== null) tags.push({ tag: tagged[1] ?? '', words: [tagged[2] ?? ''] });
    else if (trimmed !== '') tags.at(-1)?.words.push(trimmed);
  }

  const notice: string[] = [];
  const dev: string[] = [];
  const params: Record<string, string> = {};
  const returns: string[] = [];

  for (const { tag, words } of tags) {
    const value = words.filter((word) => word !== '').join(' ');
    if (value === '') continue;
    if (tag === '@notice') notice.push(value);
    else if (tag === '@dev') dev.push(value);
    else if (tag === '@return') returns.push(value);
    else if (tag === '@param') {
      const [, name = '', rest = ''] = /^(\S+)\s*([\s\S]*)$/.exec(value) ?? [];
      params[name] = rest;
    }
  }

  return {
    ...(notice.length > 0 ? { notice: notice.join(' ') } : {}),
    ...(dev.length > 0 ? { dev: dev.join(' ') } : {}),
    ...(Object.keys(params).length > 0 ? { params } : {}),
    ...(returns.length > 0 ? { returns } : {}),
  };
}

/**
 * The parameters of a list. With the source bytes, a type is its source text, as the declaration writes it
 * (`TypedValue memory`); without them, or without a range, it is the compiler's `typeString`, which the
 * signature uses (`struct TypedValue`).
 */
function parametersOf(list: unknown, sourceBytes?: Buffer): readonly ApiParameter[] {
  if (typeof list !== 'object' || list === null) return [];
  const parameters = (list as AstNode)['parameters'];
  if (!Array.isArray(parameters)) return [];

  return (parameters as AstNode[]).map((parameter) => {
    const name = String(parameter['name']);
    const typeString = String((parameter['typeDescriptions'] as AstNode | undefined)?.['typeString']);
    if (sourceBytes === undefined || parameter['src'] === undefined) return { name, type: typeString };

    const [start, end] = rangeOf(parameter['src']);
    const text = sourceBytes.subarray(start, end).toString('utf8').replace(/\s+/g, ' ').trim();
    const type = name !== '' && text.endsWith(` ${name}`) ? text.slice(0, -name.length - 1) : text;

    return { name, type };
  });
}

/** The start of `src`, which the AST writes as `start:length:file`. */
function offsetOf(src: unknown): number {
  return Number(String(src).split(':')[0]);
}

/** The start and the end of `src`, in bytes. */
function rangeOf(src: unknown): readonly [number, number] {
  const [start = 0, length = 0] = String(src).split(':').map(Number);
  return [start, start + length];
}

/**
 * The header of a function from its source bytes: from `function` to its body, or to its end when it has
 * none, with each modifier invocation cut out and the white space folded to single spaces.
 */
function declarationOf(node: AstNode, sourceBytes: Buffer): string {
  const [start, end] = rangeOf(node['src']);
  const body = node['body'] as AstNode | null | undefined;
  const headerEnd = body === null || body === undefined ? end : rangeOf(body['src'])[0];
  const modifiers = Array.isArray(node['modifiers']) ? (node['modifiers'] as AstNode[]) : [];
  const cuts = modifiers.map((modifier) => rangeOf(modifier['src'])).sort(([a], [b]) => a - b);

  let text = '';
  let cursor = start;
  for (const [cutStart, cutEnd] of cuts) {
    text += sourceBytes.subarray(cursor, cutStart).toString('utf8');
    cursor = cutEnd;
  }
  text += sourceBytes.subarray(cursor, headerEnd).toString('utf8');

  return text
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s*;\s*$/, '')
    .trim();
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
  readonly types: readonly ApiType[];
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
      ['build', ...FORGE_STD_API_SOURCES, '--ast', '--out', outDirectory, '--cache-path', join(scratch, 'cache')],
      { cwd: packageDirectory, stdio: ['ignore', 'ignore', 'inherit'] },
    );

    const contracts: ApiContract[] = [];
    const types: ApiType[] = [];
    const violations: string[] = [];

    for (const sourcePath of FORGE_STD_API_SOURCES) {
      const api = apiOfSourceUnit({
        ast: sourceUnitAst(outDirectory, sourcePath),
        sourcePath,
        sourceText: readFileSync(join(packageDirectory, sourcePath), 'utf8'),
      });
      contracts.push(...api.contracts);
      types.push(...api.types);
      violations.push(...api.violations);
    }

    return { package: FORGE_STD_PACKAGE, contracts, types, violations };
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
