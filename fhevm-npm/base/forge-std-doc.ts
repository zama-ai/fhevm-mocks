import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import { format, resolveConfig } from 'prettier';

import {
  type ApiContract,
  type ApiFunction,
  type ApiParameter,
  type ApiType,
  FORGE_STD_PACKAGE,
  type ForgeStdApi,
  forgeStdApi,
} from './forge-std-api.ts';

////////////////////////////////////////////////////////////////////////////////
// The reference of forge-fhevm-std: one JSON file per function
////////////////////////////////////////////////////////////////////////////////
// `<package>/reference/<group>/<function>.json` holds one function name, all overloads together, as a
// site-agnostic document: a site renders each file as one page. The reference is the source of truth of
// the published API:
//   - `api` declares the API, written by hand: every overload, its parameters and return values with a
//     description each. `sync forge-std-doc` writes it only once, as the scaffold of a new function.
//   - `doc` is the prose, the examples and the links, written by hand and never rewritten.
//
// In the sources, every function of the API carries a `/// @custom:api <group>.<name>` tag, and every
// other function is private. The check holds both ways: each tagged function is declared by its
// reference file, each declared overload is a tagged function, with the same signature.

/** The folder of the reference files, relative to the package. */
export const REFERENCE_DIRECTORY = 'reference';

/** The schema every reference file of a function names, relative to the reference folder. */
export const REFERENCE_SCHEMA = 'function.schema.json';

/** The schema every reference file of a type names, relative to the reference folder. */
export const TYPE_SCHEMA = 'type.schema.json';

/** The group of the types: `reference/types/<Name>.json`, id `types.<Name>`. */
export const TYPES_GROUP = 'types';

export type ReferenceValue = { readonly name: string; readonly type: string; readonly description: string };

export type ReferenceOverload = {
  readonly visibility: string;
  readonly stateMutability: string;
  readonly parameters: readonly ReferenceValue[];
  readonly returns: readonly ReferenceValue[];
};

export type ReferenceApi = {
  readonly contract: string;
  readonly source: string;
  readonly name: string;
  readonly overloads: readonly ReferenceOverload[];
};

export type ReferenceDoc = {
  /**
   * The digest of the `api` this doc was last reviewed against, set by `--accept`. When the api changes,
   * the digest no longer matches, and the check fails until the doc is reviewed and accepted again.
   */
  readonly reviewedApi?: string;
  readonly summary: string;
  readonly description: string;
  readonly callouts: readonly { readonly kind: string; readonly markdown: string }[];
  readonly examples: readonly { readonly title?: string; readonly path: string; readonly region: string }[];
  readonly related: readonly string[];
  readonly seeAlso: readonly { readonly title: string; readonly url: string }[];
};

/**
 * The api of a struct or an enum. A struct's fields that start with `_` are opaque: a test never reads
 * them, so the reference leaves them out, and a struct whose fields all start with `_` has none.
 */
export type ReferenceTypeApi = {
  readonly kind: 'struct' | 'enum';
  readonly name: string;
  readonly source: string;
  readonly fields: readonly ReferenceValue[];
  readonly members: readonly { readonly name: string; readonly description: string }[];
};

export type ReferenceFile = {
  readonly $schema: string;
  readonly id: string;
  readonly api: ReferenceApi | ReferenceTypeApi;
  readonly doc: ReferenceDoc;
};

/** The doc of a function nobody has written about yet. */
export const EMPTY_DOC: ReferenceDoc = {
  summary: '',
  description: '',
  callouts: [],
  examples: [],
  related: [],
  seeAlso: [],
};

/**
 * `StdFhevmEncrypt` → `encrypt`, `StdFhevmDecryptPublic` → `decryptPublic`. A library attached to a type
 * drops its `Lib` prefix: `LibEncryptedInput` → `encryptedInput`, the functions of `EncryptedInput`.
 */
export function groupIdOf(contractName: string): string {
  const prefix = ['StdFhevm', 'Lib'].find((p) => contractName.startsWith(p) && contractName.length > p.length);
  const name = prefix === undefined ? contractName : contractName.slice(prefix.length);

  return `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

////////////////////////////////////////////////////////////////////////////////
// The plan: what to check, and the few files to write
////////////////////////////////////////////////////////////////////////////////

export type PlannedFile = {
  /** Relative to the reference folder, with `/`. */
  readonly path: string;
  readonly content: ReferenceFile;
  /** `create`: the scaffold of a new function. `update`: a review recorded by `--accept`. */
  readonly change: 'create' | 'update' | 'none';
};

/**
 * A problem found. `file` is a reference file, relative to the reference folder, when the problem is in
 * one; a problem in a source names its place in the message.
 */
export type Violation = { readonly file?: string; readonly message: string };

export type PlanInput = {
  readonly contracts: readonly ApiContract[];
  /** The structs and enums the API sources declare. */
  readonly types?: readonly ApiType[];
  /** The reference files there are, parsed, by path relative to the reference folder. */
  readonly existing: ReadonlyMap<string, unknown>;
  /** The reference files that do not parse: never planned, so never overwritten. Reported by the caller. */
  readonly unreadable?: ReadonlySet<string>;
  /** The text of an example, by path relative to the package, or undefined when there is none. */
  readonly readExample: (path: string) => string | undefined;
  /** The ids whose doc was reviewed: their `reviewedApi` is set to the digest of their `api`. */
  readonly accept: ReadonlySet<string>;
};

export type Plan = { readonly files: readonly PlannedFile[]; readonly violations: readonly Violation[] };

const SYNC = "'fhevm-npm sync forge-std-doc'";

/** What is wrong with the reference and the sources, and what a sync writes. */
export function planReferenceFiles(input: PlanInput): Plan {
  const violations: Violation[] = [];
  const files: PlannedFile[] = [];
  const unreadable = input.unreadable ?? new Set<string>();
  const tagged = taggedFunctions(input.contracts, violations);
  const taggedTypeFiles = taggedTypes(input.types ?? [], tagged, violations);
  const ids = new Set([...tagged.keys(), ...taggedTypeFiles.keys()].map(idOfPath));
  const context = { input, ids, files, violations };

  for (const [path, { contract, functions }] of tagged) {
    if (unreadable.has(path)) continue;
    const name = functions[0]?.name ?? '';
    planEntry(context, {
      path,
      schema: REFERENCE_SCHEMA,
      scaffold: () => scaffoldApi(contract, functions),
      apiOf: (api) => (isReferenceApi(api) ? api : undefined),
      shape: '{ contract, source, name, overloads }',
      mismatches: (api) => apiMismatches(path, api as ReferenceApi, contract, functions),
      undescribed: (api) => descriptionViolations(path, api as ReferenceApi),
      example: { text: `${name}(`, verb: 'calls', pattern: new RegExp(`(?<![\\w$])${name}\\s*\\(`) },
    });
  }

  for (const [path, type] of taggedTypeFiles) {
    if (unreadable.has(path)) continue;
    planEntry(context, {
      path,
      schema: TYPE_SCHEMA,
      scaffold: () => scaffoldTypeApi(type),
      apiOf: (api) => (isReferenceTypeApi(api) ? api : undefined),
      shape: '{ kind, name, source, fields, members }',
      mismatches: (api) => typeMismatches(path, api as ReferenceTypeApi, type),
      undescribed: (api) => typeDescriptionViolations(path, api as ReferenceTypeApi),
      example: { text: type.name, verb: 'uses', pattern: new RegExp(`(?<![\\w$])${type.name}(?![\\w$])`) },
    });
  }

  for (const id of input.accept) {
    if (!ids.has(id)) violations.push({ message: `--accept names '${id}', which no tagged API function or type has` });
  }

  for (const path of [...input.existing.keys(), ...unreadable]) {
    if (tagged.has(path) || taggedTypeFiles.has(path)) continue;
    const what = path.startsWith(`${TYPES_GROUP}/`) ? 'type' : 'function';
    violations.push({
      file: path,
      message: `no tagged API ${what} of forge-fhevm-std has this id: tag the ${what}, or delete the file (a breaking change)`,
    });
  }

  return { files, violations };
}

/**
 * What every example region of an entry holds, outside comments: the call of the function, or the name of the
 * type, as a whole identifier. `text` and `verb` word the message when it does not.
 */
type ExampleMatch = { readonly text: string; readonly verb: string; readonly pattern: RegExp };

type PlanContext = {
  readonly input: PlanInput;
  readonly ids: ReadonlySet<string>;
  readonly files: PlannedFile[];
  readonly violations: Violation[];
};

/** What one kind of reference file, a function or a type, needs for its file to be planned and checked. */
type Entry = {
  readonly path: string;
  readonly schema: string;
  /** The api of a new file, from the source, with every description empty. */
  readonly scaffold: () => ReferenceApi | ReferenceTypeApi;
  /** The api of an existing file, when it has the shape the comparison can read. */
  readonly apiOf: (api: unknown) => ReferenceApi | ReferenceTypeApi | undefined;
  readonly shape: string;
  readonly mismatches: (api: ReferenceApi | ReferenceTypeApi) => readonly Violation[];
  readonly undescribed: (api: ReferenceApi | ReferenceTypeApi) => readonly Violation[];
  /** What every example region holds: the call of the function, or the name of the type. */
  readonly example: ExampleMatch;
};

/** Plans one reference file: its scaffold or its accepted review, and every violation it has. */
function planEntry(context: PlanContext, entry: Entry): void {
  const { input, ids, files, violations } = context;
  const { path } = entry;
  const id = idOfPath(path);
  const accepting = input.accept.has(id);
  const existing = input.existing.get(path);

  if (existing === undefined) {
    const content: ReferenceFile = { $schema: `../${entry.schema}`, id, api: entry.scaffold(), doc: EMPTY_DOC };
    files.push({ path, content, change: 'create' });
    violations.push(...entry.undescribed(content.api));
    violations.push(...completenessViolations({ path, id, doc: content.doc, api: content.api }));
    if (accepting) {
      violations.push({
        message: `--accept ${id}: its file does not exist yet: run ${SYNC}, write the doc, then accept it`,
      });
    }
    return;
  }

  if (!isReferenceObject(existing)) {
    violations.push({
      file: path,
      message: 'not a reference file: the file and its doc must be JSON objects: fix it by hand',
    });
    return;
  }

  const misnamed: Violation[] = [];
  if (existing['id'] !== id) {
    misnamed.push({
      file: path,
      message: `id is '${String(existing['id'])}', but the path of the file makes it '${id}': fix the id`,
    });
  }
  if (existing['$schema'] !== `../${entry.schema}`) {
    misnamed.push({
      file: path,
      message: `$schema is '${String(existing['$schema'])}', but a file of this kind names '../${entry.schema}': fix it`,
    });
  }

  violations.push(...misnamed);

  const doc = existing.doc as ReferenceDoc;
  const api = entry.apiOf(existing['api']);
  const mismatches: readonly Violation[] =
    api === undefined ? [{ file: path, message: `api is not ${entry.shape}: fix it by hand` }] : entry.mismatches(api);
  const undescribed = api === undefined ? [] : entry.undescribed(api);
  violations.push(...mismatches, ...undescribed);

  const broken = docViolations({ path, example: entry.example, doc, ids, readExample: input.readExample });

  let content = existing as unknown as ReferenceFile;
  let change: PlannedFile['change'] = 'none';
  if (accepting) {
    const refusal = acceptRefusal({ misnamed, mismatches, undescribed, broken, doc });
    if (refusal === undefined && api !== undefined) {
      content = { ...content, doc: { ...doc, reviewedApi: apiDigest(api) } };
      change = 'update';
    } else if (refusal !== undefined) {
      violations.push({ message: `--accept ${id}: ${refusal}` });
    }
  }
  files.push({ path, content, change });

  if (api !== undefined) violations.push(...completenessViolations({ path, id, doc: content.doc, api }));
  violations.push(...broken);
}

/**
 * The tagged structs and enums, by the path of their reference file. A tag that names another id is a
 * violation. So is a type a tagged function uses with no tag, or that no source of the API declares.
 */
function taggedTypes(
  types: readonly ApiType[],
  tagged: ReadonlyMap<string, TaggedGroup>,
  violations: Violation[],
): Map<string, ApiType> {
  const usedBy = new Map<string, string[]>();
  for (const [path, { contract, functions }] of tagged) {
    for (const fn of functions) {
      for (const name of fn.usesTypes ?? []) {
        usedBy.set(name, [...new Set([...(usedBy.get(name) ?? []), idOfPath(path)])]);
        if (!types.some((type) => type.name === name)) {
          violations.push({
            message:
              `${contract.source}:${String(fn.line)} ${contract.name}.${fn.name} uses ${name}, ` +
              'which no source of the API declares: add its source to FORGE_STD_API_SOURCES',
          });
        }
      }
    }
  }

  const byPath = new Map<string, ApiType>();
  for (const type of types) {
    const id = `${TYPES_GROUP}.${type.name}`;
    const where = `${type.source}:${String(type.line)} ${type.kind} ${type.name}`;
    if (type.apiTag === undefined) {
      const users = usedBy.get(type.name);
      if (users !== undefined) {
        violations.push({
          message:
            `${where} is used by ${users.join(', ')}, but has no '/// @custom:api ${id}' tag: ` +
            'tag it and document it in the reference',
        });
      }
      continue;
    }
    if (type.apiTag !== id) {
      violations.push({ message: `${where} is tagged '${type.apiTag}', but its reference id is '${id}': fix the tag` });
      continue;
    }
    byPath.set(`${TYPES_GROUP}/${type.name}.json`, type);
  }

  return byPath;
}

/** The api of a new type, from its source: its fields that are not opaque, every description empty. */
function scaffoldTypeApi(type: ApiType): ReferenceTypeApi {
  return {
    kind: type.kind,
    name: type.name,
    source: type.source,
    fields: publicFields(type).map(({ name, type: fieldType }) => ({ name, type: fieldType, description: '' })),
    members: type.members.map((name) => ({ name, description: '' })),
  };
}

/** The fields a test reads: those that do not start with `_`. */
function publicFields(type: ApiType): readonly ApiParameter[] {
  return type.fields.filter((field) => !field.name.startsWith('_'));
}

/** Every difference between the api a type's reference file declares and the type in the source. */
function typeMismatches(path: string, api: ReferenceTypeApi, type: ApiType): readonly Violation[] {
  const violations: Violation[] = [];
  const differ = (message: string) => violations.push({ file: path, message });

  for (const [field, inSource] of [
    ['kind', type.kind],
    ['name', type.name],
    ['source', type.source],
  ] as const) {
    if (api[field] !== inSource) {
      differ(`api.${field} is '${inSource}' in the source, '${String(api[field])}' in the reference`);
    }
  }
  valueMismatches(publicFields(type), api.fields, 'field').forEach(differ);
  const inReference = api.members.map((member) => member.name).join(', ');
  if (type.members.join(', ') !== inReference) {
    differ(`api.members is '${type.members.join(', ')}' in the source, '${inReference}' in the reference`);
  }

  return violations;
}

/** Every field and enum value of a type's api has a description. */
function typeDescriptionViolations(path: string, api: ReferenceTypeApi): readonly Violation[] {
  const missing = (values: readonly { readonly name: string; readonly description: string }[], what: string) =>
    values
      .filter((value) => !nonEmptyText(value.description))
      .map((value) => ({ file: path, message: `${what} '${value.name}' has no description` }));

  return [...missing(api.fields, 'field'), ...missing(api.members, 'value')];
}

/** A type api the comparison can read: its fields and members are lists of objects. */
function isReferenceTypeApi(value: unknown): value is ReferenceTypeApi {
  const values = (list: unknown) => Array.isArray(list) && list.every(isObject);

  return isObject(value) && values(value['fields']) && values(value['members']);
}

type TaggedGroup = { readonly contract: ApiContract; readonly functions: ApiFunction[] };

/**
 * The tagged functions, by the path of their reference file. A non-private function with no tag, or with
 * the tag of another function, is a violation, and is left out.
 */
function taggedFunctions(contracts: readonly ApiContract[], violations: Violation[]): Map<string, TaggedGroup> {
  const byPath = new Map<string, TaggedGroup>();

  for (const contract of contracts) {
    for (const fn of contract.functions) {
      const id = `${groupIdOf(contract.name)}.${fn.name}`;
      const where = `${contract.source}:${String(fn.line)} ${contract.name}.${fn.name}`;
      if (fn.apiTag === undefined) {
        violations.push({
          message:
            `${where} is ${fn.visibility} and has no '/// @custom:api ${id}' tag: ` +
            "tag it and document it in the reference, or make it private with a '_' prefix",
        });
        continue;
      }
      if (fn.apiTag !== id) {
        violations.push({ message: `${where} is tagged '${fn.apiTag}', but its reference id is '${id}': fix the tag` });
        continue;
      }
      const path = `${groupIdOf(contract.name)}/${fn.name}.json`;
      const entry = byPath.get(path) ?? { contract, functions: [] };
      entry.functions.push(fn);
      byPath.set(path, entry);
    }
  }

  return byPath;
}

/** The api of a new function, from its source, with every description left to write. */
function scaffoldApi(contract: ApiContract, functions: readonly ApiFunction[]): ReferenceApi {
  const undescribed = (values: readonly ApiParameter[]) =>
    values.map(({ name, type }) => ({ name, type, description: '' }));

  return {
    contract: contract.name,
    source: contract.source,
    name: functions[0]?.name ?? '',
    overloads: functions.map((fn) => ({
      visibility: fn.visibility,
      stateMutability: fn.stateMutability,
      parameters: undescribed(fn.parameters),
      returns: undescribed(fn.returns),
    })),
  };
}

/** `encryptValues(bytes,address,address)`: the name and the parameter types, without data locations. */
function overloadKey(name: string, parameters: readonly { readonly type: string }[]): string {
  return `${name}(${parameters.map(({ type }) => type.replace(/\s+(memory|calldata|storage)$/, '')).join(',')})`;
}

/** Every difference between the api a reference file declares and the tagged functions of the source. */
function apiMismatches(
  path: string,
  api: ReferenceApi,
  contract: ApiContract,
  functions: readonly ApiFunction[],
): readonly Violation[] {
  const violations: Violation[] = [];
  const differ = (message: string) => violations.push({ file: path, message });
  const name = functions[0]?.name ?? '';

  for (const [field, inSource] of [
    ['contract', contract.name],
    ['source', contract.source],
    ['name', name],
  ] as const) {
    if (api[field] !== inSource)
      differ(`api.${field} is '${inSource}' in the source, '${String(api[field])}' in the reference`);
  }

  const declared = new Map(api.overloads.map((overload) => [overloadKey(name, overload.parameters), overload]));
  const keys = api.overloads.map((overload) => overloadKey(name, overload.parameters));
  for (const key of new Set(keys.filter((key, index) => keys.indexOf(key) !== index))) {
    differ(`api.overloads declares ${key} twice: keep one`);
  }
  const sourceKeys = new Set(functions.map((fn) => overloadKey(name, fn.parameters)));

  for (const key of declared.keys()) {
    if (!sourceKeys.has(key)) {
      differ(
        `api.overloads declares ${key}, which no tagged function of the source has: ` +
          'implement it, or remove it from the reference (a breaking change)',
      );
    }
  }

  for (const fn of functions) {
    const key = overloadKey(name, fn.parameters);
    const overload = declared.get(key);
    if (overload === undefined) {
      differ(
        `the source has ${key} (${contract.source}:${String(fn.line)}), which api.overloads does not declare: add it to the reference`,
      );
      continue;
    }
    for (const field of ['visibility', 'stateMutability'] as const) {
      if (fn[field] !== overload[field]) {
        differ(`${key}: ${field} is '${fn[field]}' in the source, '${overload[field]}' in the reference`);
      }
    }
    valueMismatches(fn.parameters, overload.parameters, 'parameter').forEach((text) => differ(`${key}: ${text}`));
    valueMismatches(fn.returns, overload.returns, 'return value').forEach((text) => differ(`${key}: ${text}`));
  }

  return violations;
}

function valueMismatches(
  inSource: readonly ApiParameter[],
  inReference: readonly ReferenceValue[],
  what: string,
): readonly string[] {
  if (inSource.length !== inReference.length) {
    return [`${String(inSource.length)} ${what}(s) in the source, ${String(inReference.length)} in the reference`];
  }
  const text = ({ name, type }: { readonly name: string; readonly type: string }) => `${type}${name ? ` ${name}` : ''}`;

  return inSource.flatMap((value, index) => {
    const declared = inReference[index];
    if (declared === undefined || (value.name === declared.name && value.type === declared.type)) return [];
    return [`${what} ${String(index + 1)} is '${text(value)}' in the source, '${text(declared)}' in the reference`];
  });
}

/** Every parameter and return value of the api has a description. */
function descriptionViolations(path: string, api: ReferenceApi): readonly Violation[] {
  return api.overloads.flatMap((overload) => {
    const key = overloadKey(api.name, overload.parameters);
    const missing = (values: readonly ReferenceValue[], what: string) =>
      values.flatMap((value, index) => {
        if (nonEmptyText(value.description)) return [];
        // An unnamed value, such as most return values, is named by its position.
        const which = value.name === '' ? String(index + 1) : `'${value.name}'`;
        return [{ file: path, message: `${key}: ${what} ${which} has no description` }];
      });

    return [...missing(overload.parameters, 'parameter'), ...missing(overload.returns, 'return value')];
  });
}

/**
 * The digest of an api, as `doc.reviewedApi` records it: the signature only, the api without any
 * `description`, which is doc. For a function, its identity and, for each overload, its visibility,
 * mutability, and parameters and return values by name and type; for a type, its kind, name, source,
 * fields and values. Independent of the order of the keys.
 *
 * The docs-site keeps a copy of this digest in `docs-site/scripts/generate-reference.mjs` (`reviewed`), to
 * mark a page as a draft without depending on fhevm-npm: change both together.
 */
export function apiDigest(api: unknown): string {
  return `sha256-${createHash('sha256')
    .update(canonical(withoutDescriptions(api)))
    .digest('base64')}`;
}

function withoutDescriptions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutDescriptions);
  if (!isObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'description')
      .map(([key, inner]) => [key, withoutDescriptions(inner)]),
  );
}

/**
 * Why `--accept` cannot record a review, or undefined when it can: the reviewer read a complete doc, whose
 * examples and links resolve, next to an api that matches the source.
 */
function acceptRefusal(input: {
  readonly misnamed: readonly Violation[];
  readonly mismatches: readonly Violation[];
  readonly undescribed: readonly Violation[];
  readonly broken: readonly Violation[];
  readonly doc: Partial<ReferenceDoc>;
}): string | undefined {
  const { doc } = input;
  if (input.mismatches.length > 0) {
    return 'its api does not match the source: fix the reference or the source first, then accept it';
  }
  if (input.misnamed.length > 0) return 'its file names the wrong id or $schema: fix it first, then accept it';
  if (input.broken.length > 0) return 'its doc has a broken example or link: fix it first, then accept it';
  if (
    input.undescribed.length > 0 ||
    !nonEmptyText(doc.summary) ||
    !nonEmptyText(doc.description) ||
    !nonEmptyArray(doc.examples)
  ) {
    return 'its doc is incomplete: write its summary, description, examples and every parameter and return description first';
  }

  return undefined;
}

/**
 * Every function is documented, with at least one example, and its doc was reviewed against its current
 * api. A changed api, a new function and an empty doc all fail here, on every pull request.
 */
function completenessViolations(input: {
  readonly path: string;
  readonly id: string;
  readonly doc: ReferenceDoc;
  readonly api: ReferenceApi | ReferenceTypeApi;
}): readonly Violation[] {
  const { path: file, id, doc } = input;
  const violations: Violation[] = [];
  const accept = `run 'fhevm-npm sync forge-std-doc --accept ${id}'`;

  if (!nonEmptyText(doc.summary)) violations.push({ file, message: 'doc.summary is empty' });
  if (!nonEmptyText(doc.description)) violations.push({ file, message: 'doc.description is empty' });
  if (!nonEmptyArray(doc.examples)) {
    violations.push({ file, message: 'doc.examples is empty: every page shows at least one compiled example' });
  }
  if (doc.reviewedApi === undefined) {
    violations.push({ file, message: `the doc was never reviewed against this api: update it, then ${accept}` });
  } else if (doc.reviewedApi !== apiDigest(input.api)) {
    violations.push({ file, message: `its api changed since its doc was reviewed: update the doc, then ${accept}` });
  }

  return violations;
}

const nonEmptyText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';
const nonEmptyArray = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A parsed file whose top level and `doc` are objects: what the plan can read without guessing. */
function isReferenceObject(value: unknown): value is Record<string, unknown> & { readonly doc: object } {
  return isObject(value) && isObject(value['doc']);
}

/** An api the comparison can read: its overloads, parameters and return values are lists of objects. */
function isReferenceApi(value: unknown): value is ReferenceApi {
  const values = (list: unknown) => Array.isArray(list) && list.every(isObject);

  return (
    isObject(value) &&
    Array.isArray(value['overloads']) &&
    value['overloads'].every(
      (overload: unknown) => isObject(overload) && values(overload['parameters']) && values(overload['returns']),
    )
  );
}

function idOfPath(path: string): string {
  return path.replace(/\.json$/, '').replace('/', '.');
}

/** Sorts by code point, so that a digest does not depend on the locale of the machine. */
function byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) => byCodePoint(a, b));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${canonical(inner)}`).join(',')}}`;
  }

  // `undefined` has no JSON text; a missing value digests as `null`.
  return JSON.stringify(value) ?? 'null';
}

type DocViolationsInput = {
  readonly path: string;
  /** What every example region holds, and the verb of the message when it does not. */
  readonly example: ExampleMatch;
  readonly doc: ReferenceDoc;
  readonly ids: ReadonlySet<string>;
  readonly readExample: (path: string) => string | undefined;
};

/**
 * A link to a function that has no file, or an example that cannot be quoted or does not call the
 * function. The doc is written by hand, so its shape is checked here too, before it is read.
 */
function docViolations(input: DocViolationsInput): readonly Violation[] {
  const violations: Violation[] = [];
  const { path: file, doc } = input;
  const related: readonly unknown[] = Array.isArray(doc.related) ? doc.related : [];
  const examples: readonly unknown[] = Array.isArray(doc.examples) ? doc.examples : [];

  related.forEach((id, index) => {
    if (typeof id !== 'string') {
      violations.push({ file, message: `doc.related[${String(index)}] is not a function id` });
    } else if (!input.ids.has(id)) {
      violations.push({ file, message: `related names '${id}', which no reference file holds` });
    }
  });

  examples.forEach((example, index) => {
    if (!isObject(example) || typeof example['path'] !== 'string' || typeof example['region'] !== 'string') {
      violations.push({ file, message: `doc.examples[${String(index)}] is not { path, region }` });
      return;
    }
    const { path, region } = example as { readonly path: string; readonly region: string };
    const text = input.readExample(path);
    const code = text === undefined ? undefined : regionOf(text, region);
    if (text === undefined) {
      violations.push({ file, message: `example '${path}' does not exist` });
    } else if (code === undefined) {
      violations.push({
        file,
        message: `example '${path}' has no '// [!region ${region}]' … '// [!endregion ${region}]'`,
      });
    } else if (!input.example.pattern.test(withoutComments(code))) {
      violations.push({
        file,
        message: `example '${path}' region '${region}' never ${input.example.verb} ${input.example.text}`,
      });
    }
  });

  return violations;
}

/** Solidity without its comments, so that an example only mentioning a function in a comment fails. */
function withoutComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

/**
 * The lines between `// [!region <name>]` and `// [!endregion <name>]`, without the markers, dedented by
 * their common indentation. Undefined when the region is missing.
 */
export function regionOf(text: string, region: string): string | undefined {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === `// [!region ${region}]`);
  const end = lines.findIndex((line, index) => index > start && line.trim() === `// [!endregion ${region}]`);
  if (start === -1 || end === -1) return undefined;

  const body = lines.slice(start + 1, end);
  const indent = Math.min(
    ...body.filter((line) => line.trim() !== '').map((line) => line.length - line.trimStart().length),
  );

  return body.map((line) => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n');
}

////////////////////////////////////////////////////////////////////////////////
// From the package
////////////////////////////////////////////////////////////////////////////////

export type SyncForgeStdDocResult = {
  readonly referenceDirectory: string;
  readonly files: readonly PlannedFile[];
  /** Each one printable as it is: a file is named by its path from the workspace root. */
  readonly violations: readonly string[];
};

/**
 * Checks the reference against the tagged functions of the sources, both ways. Without `check`, writes
 * the scaffold of each new tagged function, and the reviews that `--accept` records; it never rewrites
 * an existing `api` or `doc`. Every file must match the schema.
 */
export async function syncForgeStdDoc(input: {
  readonly workspaceRoot: string;
  readonly check: boolean;
  /** Function ids whose doc was reviewed against their current api. Refused with `check`. */
  readonly accept: readonly string[];
  /** Reads the API from the sources; replaced in tests. */
  readonly readApi?: (workspaceRoot: string) => ForgeStdApi;
}): Promise<SyncForgeStdDocResult> {
  const packageDirectory = join(input.workspaceRoot, FORGE_STD_PACKAGE);
  const referenceDirectory = join(packageDirectory, REFERENCE_DIRECTORY);
  const fromRoot = `${FORGE_STD_PACKAGE}/${REFERENCE_DIRECTORY}`;
  const api = (input.readApi ?? forgeStdApi)(input.workspaceRoot);

  const existing = new Map<string, unknown>();
  const unreadable = new Set<string>();
  const violations: Violation[] = [];
  for (const path of referenceFilePaths(referenceDirectory)) {
    try {
      existing.set(path, JSON.parse(readFileSync(join(referenceDirectory, path), 'utf8')));
    } catch (error) {
      unreadable.add(path);
      const reason = error instanceof Error ? error.message : String(error);
      violations.push({ file: path, message: `not valid JSON (${reason}): fix it by hand` });
    }
  }

  const plan = planReferenceFiles({
    contracts: api.contracts,
    types: api.types,
    existing,
    unreadable,
    accept: new Set(input.check ? [] : input.accept),
    readExample: (path) => {
      const file = join(packageDirectory, path);
      return existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : undefined;
    },
  });
  violations.push(...plan.violations);
  const invalid = schemaViolations(referenceDirectory, plan.files);
  violations.push(...invalid);
  const invalidFiles = new Set(invalid.map((violation) => violation.file));

  for (const file of plan.files) {
    if (file.change === 'none') continue;
    // A review is recorded only on a file that matches its schema: the reviewer read a valid file.
    if (file.change === 'update' && invalidFiles.has(file.path)) {
      violations.push({
        message: `--accept ${file.content.id}: its file does not match its schema: fix it first, then accept it`,
      });
      continue;
    }
    if (input.check) {
      violations.push({ file: file.path, message: `missing: run ${SYNC} to scaffold it` });
      continue;
    }
    const target = join(referenceDirectory, file.path);
    mkdirSync(dirname(target), { recursive: true });
    const config = (await resolveConfig(target)) ?? {};
    writeFileSync(target, await format(JSON.stringify(file.content), { ...config, filepath: target }));
  }

  return {
    referenceDirectory,
    files: plan.files,
    violations: [
      ...api.violations.map((violation) => `${FORGE_STD_PACKAGE}/${violation}`),
      ...violations.map((violation) =>
        violation.file === undefined
          ? sourceViolation(violation.message)
          : `${fromRoot}/${violation.file}: ${violation.message}`,
      ),
    ],
  };
}

/** A violation that starts with a source path of the package is printed from the workspace root. */
function sourceViolation(message: string): string {
  return message.startsWith('pkg/') ? `${FORGE_STD_PACKAGE}/${message}` : message;
}

/** Every reference file, relative to the reference folder, with `/`: `<group>/<function>.json`. */
function referenceFilePaths(referenceDirectory: string): readonly string[] {
  if (!existsSync(referenceDirectory)) return [];

  return readdirSync(referenceDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((group) =>
      readdirSync(join(referenceDirectory, group.name))
        .filter((file) => file.endsWith('.json'))
        .map((file) =>
          relative(referenceDirectory, join(referenceDirectory, group.name, file))
            .split(sep)
            .join('/'),
        ),
    )
    .sort();
}

/** Every file against its schema: `type.schema.json` in the types group, `function.schema.json` elsewhere. */
function schemaViolations(referenceDirectory: string, files: readonly PlannedFile[]): readonly Violation[] {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false });
  const validators = new Map<string, ReturnType<typeof ajv.compile> | undefined>();
  const validatorOf = (schema: string) => {
    if (!validators.has(schema)) {
      const schemaFile = join(referenceDirectory, schema);
      validators.set(
        schema,
        existsSync(schemaFile) ? ajv.compile(JSON.parse(readFileSync(schemaFile, 'utf8')) as object) : undefined,
      );
    }
    return validators.get(schema);
  };

  return files.flatMap((file) => {
    const schema = file.path.startsWith(`${TYPES_GROUP}/`) ? TYPE_SCHEMA : REFERENCE_SCHEMA;
    const validate = validatorOf(schema);
    if (validate === undefined) return [{ file: schema, message: 'missing, so no reference file can be validated' }];
    return validate(file.content)
      ? []
      : (validate.errors ?? []).map((error) => ({
          file: file.path,
          message: `${error.instancePath || '/'} ${error.message ?? 'does not match the schema'}`,
        }));
  });
}
