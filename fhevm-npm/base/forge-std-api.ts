import type { Dirent } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';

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

/** The folder of the sources, relative to the package. */
const FORGE_STD_SOURCE_DIRECTORY = 'pkg/src';

/**
 * The public sources left out of the reference for now, relative to the package. A user may reach them by their
 * path, but their elements have no tag and no page until the owner decides how to document them.
 */
export const FORGE_STD_UNDOCUMENTED_SOURCES: readonly string[] = [
  // The debug build of ZamaConfig: the `fhevm-debug` profile remaps @fhevm/solidity's ZamaConfig.sol to it.
  'pkg/src/config/DebugZamaConfig.sol',
];

/**
 * The public sources, relative to the package: every `.sol` file of `pkg/src` outside a folder whose name starts
 * with `_`, as `_private/` and `_host/` (rules/forge-fhevm-std/PUBLIC_API.md), and not left out of the reference by
 * FORGE_STD_UNDOCUMENTED_SOURCES. Every element they declare is API.
 */
export function forgeStdApiSources(packageDirectory: string): readonly string[] {
  const root = join(packageDirectory, FORGE_STD_SOURCE_DIRECTORY);
  const walk = (directory: string): string[] =>
    existsSync(directory)
      ? readdirSync(directory, { withFileTypes: true }).flatMap((entry: Dirent<string>) => {
          if (entry.isDirectory()) return entry.name.startsWith('_') ? [] : walk(join(directory, entry.name));
          return entry.name.endsWith('.sol') ? [relative(packageDirectory, join(directory, entry.name))] : [];
        })
      : [];

  return walk(root)
    .filter((source: string) => !FORGE_STD_UNDOCUMENTED_SOURCES.includes(source))
    .sort();
}

/**
 * The structs of another package that the API uses, by name, with the source that declares them there. Such a
 * type has no tag and no reference file: the doc of a function that uses it describes it and links to the source.
 */
export const FORGE_STD_EXTERNAL_TYPES: Readonly<Record<string, string>> = {
  // getCoprocessorConfig returns a copy in pkg/src/_host/shared/, with the same name and the same fields.
  CoprocessorConfig: '@fhevm/solidity/lib/Impl.sol',
};

/**
 * The constants whose value the build writes from another file, by id. The value changes at each release, so the
 * reference records no value for them, and the check never compares one.
 */
export const FORGE_STD_BUILD_WRITTEN_CONSTANTS: readonly string[] = [
  // internal/generateVersion.ts writes it from the version of pkg/package.json.
  'version.VERSION',
];

export type ApiParameter = {
  readonly name: string;
  readonly type: string;
};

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
  /**
   * The id of the element that replaces it, from its `/// @custom:deprecated <id>` tag. Absent when not
   * deprecated.
   */
  readonly deprecatedBy?: string;
  /** The structs and enums its parameters and return values use, by name, sorted. Absent when none. */
  readonly usesTypes?: readonly string[];
  /** True when its NatSpec holds more than its tag: the doc of an API element lives in its reference file. */
  readonly extraNatSpec?: true;
  /** The names of the modifiers it invokes, as `unmetered`. Absent when none. */
  readonly modifiers?: readonly string[];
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
  /**
   * The id of the element that replaces it, from its `/// @custom:deprecated <id>` tag. Absent when not
   * deprecated.
   */
  readonly deprecatedBy?: string;
  /** A struct's fields, with their types as the compiler gives them. Empty for an enum. */
  readonly fields: readonly ApiParameter[];
  /** An enum's values. Empty for a struct. */
  readonly members: readonly string[];
  readonly extraNatSpec?: true;
};

/** A custom error that a public source declares, in a contract or at the top level. */
export type ApiError = {
  readonly name: string;
  /** The contract or library that declares it; for a top-level error, the first contract of its file. */
  readonly container?: string;
  readonly source: string;
  readonly line: number;
  readonly apiTag?: string;
  /**
   * The id of the element that replaces it, from its `/// @custom:deprecated <id>` tag. Absent when not
   * deprecated.
   */
  readonly deprecatedBy?: string;
  readonly parameters: readonly ApiParameter[];
  readonly extraNatSpec?: true;
};

/**
 * A constant that a public source declares, in a contract or at the top level. solc keeps no NatSpec for a
 * top-level constant, so its tag is read from the `///` lines just above it in the source.
 */
export type ApiConstant = {
  readonly name: string;
  /** The contract or library that declares it; for a top-level constant, the first contract of its file. */
  readonly container?: string;
  readonly source: string;
  readonly line: number;
  readonly apiTag?: string;
  /**
   * The id of the element that replaces it, from its `/// @custom:deprecated <id>` tag. Absent when not
   * deprecated.
   */
  readonly deprecatedBy?: string;
  /** Its type, as the source writes it: `string`, `address`. */
  readonly type: string;
  /** Its value, as the source writes it, on one line. */
  readonly value: string;
  readonly extraNatSpec?: true;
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
  readonly errors: readonly ApiError[];
  readonly constants: readonly ApiConstant[];
  /** One line for each API function named with the `_` prefix. */
  readonly violations: readonly string[];
};

////////////////////////////////////////////////////////////////////////////////
// From an AST
////////////////////////////////////////////////////////////////////////////////

export type AstNode = {
  readonly nodeType?: unknown;
  readonly [key: string]: unknown;
};

const API_VISIBILITIES = new Set(['public', 'external', 'internal']);

export type ApiOfSourceUnitInput = {
  /** The `ast` of a forge artifact: a `SourceUnit`. */
  readonly ast: unknown;
  readonly sourcePath: string;
  /** The text of the source, to turn the byte offsets of the AST into lines. */
  readonly sourceText: string;
};

/**
 * The API of the contracts that a source unit declares, and the API functions named like private ones.
 */
export function apiOfSourceUnit(input: ApiOfSourceUnitInput): SourceApi {
  const lineOf = lineFinder(input.sourceText);
  const sourceBytes = Buffer.from(input.sourceText, 'utf8');
  const contracts: ApiContract[] = [];
  const violations: string[] = [];
  const types: ApiType[] = [];
  const errors: ApiError[] = [];
  const constants: ApiConstant[] = [];
  const isType = (node: AstNode) => node.nodeType === 'StructDefinition' || node.nodeType === 'EnumDefinition';
  const isError = (node: AstNode) => node.nodeType === 'ErrorDefinition';
  const isConstant = (node: AstNode) => node.nodeType === 'VariableDeclaration' && node['constant'] === true;
  const contractNodes = childNodes(input.ast).filter((node: AstNode) => node.nodeType === 'ContractDefinition');
  const fileContainer = contractNodes[0] === undefined ? undefined : String(contractNodes[0]['name']);
  const at = {
    source: input.sourcePath,
    lineOf,
    sourceBytes,
  };

  for (const node of childNodes(input.ast).filter(isType)) types.push(_typeOf(node, input.sourcePath, lineOf));
  for (const node of childNodes(input.ast).filter(isError)) errors.push(_errorOf(node, fileContainer, at));
  for (const node of childNodes(input.ast).filter(isConstant)) {
    // A top-level constant: its NatSpec is not in the AST, so read it from the source.
    constants.push(
      _constantOf({
        node,
        container: fileContainer,
        at,
        text: commentAbove(input.sourceText, lineOf(offsetOf(node['src']))),
      }),
    );
  }
  for (const contract of contractNodes) {
    const container = String(contract['name']);
    for (const node of childNodes(contract).filter(isType)) types.push(_typeOf(node, input.sourcePath, lineOf));
    for (const node of childNodes(contract).filter(isError)) errors.push(_errorOf(node, container, at));
    for (const node of childNodes(contract).filter(isConstant)) {
      if (node['visibility'] !== 'private')
        constants.push(
          _constantOf({
            node,
            container,
            at,
            text: documentationText(node),
          }),
        );
    }
  }

  for (const contract of childNodes(input.ast).filter((node: AstNode) => node.nodeType === 'ContractDefinition')) {
    const contractName = String(contract['name']);
    const functions: ApiFunction[] = [];

    for (const node of childNodes(contract).filter(_isPlainFunction)) {
      const visibility = String(node['visibility']);
      if (!API_VISIBILITIES.has(visibility)) continue;

      const apiFunction = _functionOf(node, lineOf, sourceBytes);
      // A hook, as `_enterUnmetered`: an internal function that a contract must override, which Solidity
      // cannot make private. Its `_` says it is not API.
      const hook = apiFunction.name.startsWith('_') && (node['virtual'] === true || node['overrides'] != null);
      if (hook && visibility === 'internal') continue;
      // An override is documented by the function it overrides: it is the same element of the API.
      if (node['overrides'] != null) continue;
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

  return {
    contracts,
    types,
    errors,
    constants,
    violations,
  };
}

type Where = {
  readonly source: string;
  readonly lineOf: (offset: number) => number;
  readonly sourceBytes: Buffer;
};

function _errorOf(node: AstNode, container: string | undefined, at: Where): ApiError {
  const text = documentationText(node);
  return {
    name: String(node['name']),
    ...(container === undefined ? {} : { container }),
    source: at.source,
    line: at.lineOf(offsetOf(node['src'])),
    ...apiTagOf(text),
    ...deprecatedTagOf(text),
    parameters: _parametersOf(node['parameters'], at.sourceBytes),
    ...extraNatSpecOf(text),
  };
}

type ConstantOfParameters = {
  readonly node: AstNode;
  readonly container: string | undefined;
  readonly at: Where;
  readonly text: string | undefined;
};

function _constantOf(params: ConstantOfParameters): ApiConstant {
  const { node, container, at, text } = params;

  const typeName = node['typeName'] as AstNode | undefined;
  const value = node['value'] as AstNode | undefined;
  const sourceText = (part: AstNode | undefined) => {
    if (part === undefined) return '';
    const [start, end] = rangeOf(part['src']);
    return at.sourceBytes.subarray(start, end).toString('utf8').replace(/\s+/g, ' ').trim();
  };
  return {
    name: String(node['name']),
    ...(container === undefined ? {} : { container }),
    source: at.source,
    line: at.lineOf(offsetOf(node['src'])),
    ...apiTagOf(text),
    ...deprecatedTagOf(text),
    type: sourceText(typeName),
    value: sourceText(value),
    ...extraNatSpecOf(text),
  };
}

/**
 * The text of the `///` lines above a line of the source, past any plain `//` lines, without the slashes, or
 * undefined.
 */
export function commentAbove(sourceText: string, line: number): string | undefined {
  const lines = sourceText.split('\n');
  const comment: string[] = [];
  for (let index = line - 2; index >= 0; index--) {
    const trimmed = (lines[index] ?? '').trim();
    // A plain comment, as a maintainer note or a forge-lint line, may sit between the tag and the declaration, as
    // solc allows it for the NatSpec it keeps.
    if (trimmed.startsWith('//') && !trimmed.startsWith('///')) continue;
    if (!trimmed.startsWith('///')) break;
    comment.unshift(trimmed.slice(3).trim());
  }
  return comment.length === 0 ? undefined : comment.join('\n');
}

/**
 * The NatSpec blocks of a source that hold more than `@custom:api` and `@custom:deprecated` lines, by the line they
 * start on. A public file keeps no other NatSpec: the doc of the API lives in the reference, and a maintainer note is
 * a plain `//` comment.
 */
export function natSpecBlocksBesidesTags(sourceText: string): readonly number[] {
  const lines = sourceText.split('\n');
  const found: number[] = [];
  for (let index = 0; index < lines.length; index++) {
    const trimmed = (lines[index] ?? '').trim();
    if (trimmed.startsWith('/**')) {
      const start = index;
      let text = trimmed.slice(3);
      while (!text.includes('*/') && index + 1 < lines.length) text += `\n${(lines[++index] ?? '').trim()}`;
      if (extraNatSpecOf(text.replace(/\*\/.*$/s, '')).extraNatSpec) found.push(start + 1);
    } else if (trimmed.startsWith('///')) {
      const start = index;
      const block = [trimmed.slice(3)];
      while ((lines[index + 1] ?? '').trim().startsWith('///')) block.push((lines[++index] ?? '').trim().slice(3));
      if (extraNatSpecOf(block.join('\n')).extraNatSpec) found.push(start + 1);
    }
  }
  return found;
}

/**
 * `{ extraNatSpec }` when a NatSpec comment holds anything besides its `@custom:api` and `@custom:deprecated` lines.
 */
export function extraNatSpecOf(text: string | undefined): { readonly extraNatSpec?: true } {
  const rest = (text ?? '')
    .split('\n')
    .map((line: string) => line.replace(/^\s*\*?\s*/, '').trim())
    // A tag counts only in its exact form, one id after it: any other `@custom:deprecated` line is reported, never
    // read as a tag that `deprecatedTagOf` then ignores.
    .filter((line: string) => line !== '' && !/^@custom:(?:api|deprecated)\s+\S+$/.test(line));
  return rest.length === 0 ? {} : { extraNatSpec: true };
}

function _typeOf(node: AstNode, source: string, lineOf: (offset: number) => number): ApiType {
  const members = Array.isArray(node['members']) ? (node['members'] as AstNode[]) : [];
  const struct = node.nodeType === 'StructDefinition';

  return {
    kind: struct ? 'struct' : 'enum',
    name: String(node['name']),
    source,
    line: lineOf(offsetOf(node['src'])),
    ...apiTagOf(documentationText(node)),
    ...deprecatedTagOf(documentationText(node)),
    ...extraNatSpecOf(documentationText(node)),
    fields: struct
      ? members.map((member: AstNode) => ({
          name: String(member['name']),
          type: typeStringOf(member),
        }))
      : [],
    members: struct ? [] : members.map((member: AstNode) => String(member['name'])),
  };
}

export function typeStringOf(node: AstNode): string {
  const descriptions = node['typeDescriptions'];
  const typeString =
    typeof descriptions === 'object' && descriptions !== null ? (descriptions as AstNode)['typeString'] : undefined;

  return typeof typeString === 'string' ? typeString : '';
}

/**
 * `{ usesTypes }`: the structs and enums named by the compiler's types of a function, or nothing.
 */
function _usesTypesOf(node: AstNode): { readonly usesTypes?: readonly string[] } {
  const declarations = [node['parameters'], node['returnParameters']].flatMap((list: unknown) => {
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

export function childNodes(node: unknown): readonly AstNode[] {
  if (typeof node !== 'object' || node === null) return [];
  const nodes = (node as AstNode)['nodes'];

  return Array.isArray(nodes) ? (nodes as AstNode[]) : [];
}

/**
 * A function, not a constructor, a fallback, a receive function or a modifier.
 */
function _isPlainFunction(node: AstNode): boolean {
  return node.nodeType === 'FunctionDefinition' && node['kind'] === 'function';
}

function _functionOf(node: AstNode, lineOf: (offset: number) => number, sourceBytes: Buffer): ApiFunction {
  const name = String(node['name']);
  const parameters = _parametersOf(node['parameters'], sourceBytes);
  const signatureTypes = _parametersOf(node['parameters']).map((parameter: ApiParameter) => parameter.type);

  return {
    name,
    signature: `${name}(${signatureTypes.join(',')})`,
    declaration: _declarationOf(node, sourceBytes),
    visibility: String(node['visibility']),
    stateMutability: String(node['stateMutability']),
    parameters,
    returns: _parametersOf(node['returnParameters'], sourceBytes),
    line: lineOf(offsetOf(node['src'])),
    natspec: natSpecOf(documentationText(node)),
    ...apiTagOf(documentationText(node)),
    ...deprecatedTagOf(documentationText(node)),
    ..._usesTypesOf(node),
    ...extraNatSpecOf(documentationText(node)),
    ..._modifiersOf(node),
  };
}

/**
 * `{ modifiers }`: the names of the modifiers a function invokes, as `unmetered`, or nothing.
 */
function _modifiersOf(node: AstNode): { readonly modifiers?: readonly string[] } {
  const invocations = Array.isArray(node['modifiers']) ? (node['modifiers'] as AstNode[]) : [];
  const names = invocations
    .map((invocation: AstNode) => (invocation['modifierName'] as AstNode | undefined)?.['name'])
    .filter((name: unknown): name is string => typeof name === 'string');
  return names.length === 0 ? {} : { modifiers: names };
}

/**
 * `{ apiTag }` from a `@custom:api <id>` line of a NatSpec comment, or nothing.
 */
export function apiTagOf(text: string | undefined): { readonly apiTag?: string } {
  const tag = /^\s*@custom:api\s+(\S+)\s*$/m.exec(text ?? '')?.[1];

  return tag === undefined ? {} : { apiTag: tag };
}

/**
 * `{ deprecatedBy }` from a `@custom:deprecated <id>` line of a NatSpec comment, or nothing. The id is the element of
 * the API that replaces the deprecated one; the reference file of the element says since when.
 */
export function deprecatedTagOf(text: string | undefined): { readonly deprecatedBy?: string } {
  const replacement = /^\s*@custom:deprecated\s+(\S+)\s*$/m.exec(text ?? '')?.[1];

  return replacement === undefined ? {} : { deprecatedBy: replacement };
}

/**
 * The text of the NatSpec comment of a node, as the AST gives it, or undefined when it has none.
 */
export function documentationText(node: AstNode): string | undefined {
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

  const tags: {
    tag: string;
    words: string[];
  }[] = [
    {
      tag: '@notice',
      words: [],
    },
  ];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const tagged = /^(@[\w:-]+)\s*(.*)$/.exec(trimmed);
    if (tagged !== null)
      tags.push({
        tag: tagged[1] ?? '',
        words: [tagged[2] ?? ''],
      });
    else if (trimmed !== '') tags.at(-1)?.words.push(trimmed);
  }

  const notice: string[] = [];
  const dev: string[] = [];
  const params: Record<string, string> = {};
  const returns: string[] = [];

  for (const { tag, words } of tags) {
    const value = words.filter((word: string) => word !== '').join(' ');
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
function _parametersOf(list: unknown, sourceBytes?: Buffer): readonly ApiParameter[] {
  if (typeof list !== 'object' || list === null) return [];
  const parameters = (list as AstNode)['parameters'];
  if (!Array.isArray(parameters)) return [];

  return (parameters as AstNode[]).map((parameter: AstNode) => {
    const name = String(parameter['name']);
    const typeString = String((parameter['typeDescriptions'] as AstNode | undefined)?.['typeString']);
    if (sourceBytes === undefined || parameter['src'] === undefined)
      return {
        name,
        type: typeString,
      };

    const [start, end] = rangeOf(parameter['src']);
    const text = sourceBytes.subarray(start, end).toString('utf8').replace(/\s+/g, ' ').trim();
    const type = name !== '' && text.endsWith(` ${name}`) ? text.slice(0, -name.length - 1) : text;

    return {
      name,
      type,
    };
  });
}

/**
 * The start of `src`, which the AST writes as `start:length:file`.
 */
export function offsetOf(src: unknown): number {
  return Number(String(src).split(':')[0]);
}

/**
 * The start and the end of `src`, in bytes.
 */
export function rangeOf(src: unknown): readonly [number, number] {
  const [start = 0, length = 0] = String(src).split(':').map(Number);
  return [start, start + length];
}

/**
 * The header of a function from its source bytes: from `function` to its body, or to its end when it has
 * none, with each modifier invocation cut out and the white space folded to single spaces.
 */
function _declarationOf(node: AstNode, sourceBytes: Buffer): string {
  const [start, end] = rangeOf(node['src']);
  // eslint-disable-next-line fhevm-devex/no-null-type
  const body = node['body'] as AstNode | null | undefined;
  const headerEnd = body === null || body === undefined ? end : rangeOf(body['src'])[0];
  const modifiers = Array.isArray(node['modifiers']) ? (node['modifiers'] as AstNode[]) : [];
  const cuts = modifiers
    .map((modifier: AstNode) => rangeOf(modifier['src']))
    .sort(([a]: readonly [number, number], [b]: readonly [number, number]) => a - b);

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
export function lineFinder(sourceText: string): (offset: number) => number {
  const bytes = Buffer.from(sourceText, 'utf8');

  return (offset: number) => {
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
  readonly errors?: readonly ApiError[];
  readonly constants?: readonly ApiConstant[];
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

  const sources = forgeStdApiSources(packageDirectory);

  try {
    execFileSync(
      'forge',
      ['build', ...sources, '--ast', '--out', outDirectory, '--cache-path', join(scratch, 'cache')],
      {
        cwd: packageDirectory,
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    );

    const contracts: ApiContract[] = [];
    const types: ApiType[] = [];
    const errors: ApiError[] = [];
    const constants: ApiConstant[] = [];
    const violations: string[] = [];

    for (const sourcePath of sources) {
      const api = apiOfSourceUnit({
        ast: sourceUnitAst(outDirectory, sourcePath),
        sourcePath,
        sourceText: readFileSync(join(packageDirectory, sourcePath), 'utf8'),
      });
      contracts.push(...api.contracts);
      types.push(...api.types);
      errors.push(...api.errors);
      constants.push(...api.constants);
      violations.push(...api.violations);
      for (const line of natSpecBlocksBesidesTags(readFileSync(join(packageDirectory, sourcePath), 'utf8'))) {
        violations.push(
          `${sourcePath}:${String(line)} NatSpec in a public file holds more than '@custom:api' and '@custom:deprecated' tags: ` +
            'move the doc to the reference file, and write a maintainer note as a plain // comment',
        );
      }
    }

    return {
      package: FORGE_STD_PACKAGE,
      contracts,
      types,
      errors,
      constants,
      violations,
    };
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true,
    });
  }
}

/**
 * The AST of a source, from any artifact forge wrote for it: each one holds the whole source unit.
 *
 * Two sources with the same file name, as `interfaces/IInputVerifier.sol` and
 * `_host/_internal/interfaces/IInputVerifier.sol`, share artifact directories: forge resolves the clash
 * artifact by artifact, so `out/IInputVerifier.sol/` can hold the `IInputVerifier.json` of one source next
 * to the `FHEVMExecutor.json` of the other. So an artifact is chosen by the `absolutePath` of its AST, never
 * by its directory alone.
 */
export function sourceUnitAst(outDirectory: string, sourcePath: string): unknown {
  const candidates: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = join(directory, entry.name);
      if (entry.name === basename(sourcePath)) candidates.push(full);
      else if (!entry.name.endsWith('.sol')) walk(full);
    }
  };
  walk(outDirectory);

  for (const artifactDirectory of candidates) {
    for (const artifact of readdirSync(artifactDirectory)
      .filter((file: string) => file.endsWith('.json'))
      .sort()) {
      const ast = (JSON.parse(readFileSync(join(artifactDirectory, artifact), 'utf8')) as { readonly ast?: unknown })
        .ast as { readonly absolutePath?: unknown } | undefined;
      if (ast === undefined) throw new Error(`The artifact ${artifact} of ${sourcePath} holds no AST.`);
      if (typeof ast.absolutePath === 'string' && ast.absolutePath.endsWith(sourcePath)) return ast;
    }
  }

  throw new Error(`forge wrote no artifact for ${sourcePath} in ${outDirectory}.`);
}
