import type { ErrorObject, SchemaObject, ValidateFunction } from 'ajv/dist/2020.js';
import type { Dirent } from 'node:fs';
import type {
  ApiConstant,
  ApiContract,
  ApiError,
  ApiFunction,
  ApiParameter,
  ApiType,
  ForgeStdApi,
} from './forge-std-api.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { format, resolveConfig } from 'prettier';
import {
  FORGE_STD_PACKAGE,
  FORGE_STD_BUILD_WRITTEN_CONSTANTS,
  FORGE_STD_EXTERNAL_TYPES,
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

/** The schema every reference file of a custom error names, relative to the reference folder. */
export const ERROR_SCHEMA = 'error.schema.json';

/** The schema every reference file of a constant names, relative to the reference folder. */
export const CONSTANT_SCHEMA = 'constant.schema.json';

/** The group of the types: `reference/types/<Name>.json`, id `types.<Name>`. */
export const TYPES_GROUP = 'types';

export type ReferenceValue = {
  readonly name: string;
  readonly type: string;
  readonly description: string;
};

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
  readonly callouts: ReadonlyArray<{
    readonly kind: string;
    readonly markdown: string;
  }>;
  readonly examples: ReadonlyArray<{
    readonly title?: string;
    readonly path: string;
    readonly region: string;
  }>;
  readonly related: readonly string[];
  readonly seeAlso: ReadonlyArray<{
    readonly title: string;
    readonly url: string;
  }>;
  /** The flags of the element, ids of `reference/flags.json`, as `sdk-call`. Absent when none. */
  readonly flags?: readonly string[];
  /**
   * Present when the element is deprecated: the version that deprecated it, and the id of the element that replaces
   * it. Follows the `@custom:deprecated <id>` tag of the source. Absent when the element is not deprecated.
   */
  readonly deprecated?: ReferenceDeprecation;
};

/** The deprecation of an element: since which version, and the element of the API to use instead. */
export type ReferenceDeprecation = {
  readonly since: string;
  readonly replacedBy: string;
};

/** The file of the flags, next to the groups of the reference: each flag with its summary and its description. */
export const FLAGS_FILE = 'flags.json';

/** The flag of a function that pauses gas metering: its source invokes the `unmetered` modifier. */
export const UNMETERED_FLAG = 'unmetered';

/** A flag: the kinds of element it describes directly, and its text. */
export type FlagDefinition = {
  readonly appliesTo: readonly ElementKind[];
  /** A short warning, shown in an orange box at the top of the section of the flag: the mistake to avoid. */
  readonly warning?: string;
  readonly summary: string;
  readonly description: string;
};

/** The kinds of element of the reference: what a flag may apply to. */
export type ElementKind = 'function' | 'type' | 'error' | 'constant';

/** The page that documents the flags, relative to the package: generated from `reference/flags.json`. */
export const FLAGS_PAGE = 'docs/reference/flags.md';

/** An enum value of a type, or a field of a struct, with its description. */
export type DescribedName = {
  readonly name: string;
  readonly description: string;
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
  readonly members: readonly DescribedName[];
};

/** The api of a custom error: where it is declared, and its parameters. */
export type ReferenceErrorApi = {
  readonly kind: 'error';
  readonly contract: string;
  readonly source: string;
  readonly name: string;
  readonly parameters: readonly ReferenceValue[];
};

/** The api of a constant: where it is declared, its type and its value, as the source writes them. */
export type ReferenceConstantApi = {
  readonly kind: 'constant';
  readonly contract: string;
  readonly source: string;
  readonly name: string;
  readonly type: string;
  /** Absent for a constant whose value the build writes: `FORGE_STD_BUILD_WRITTEN_CONSTANTS`. */
  readonly value?: string;
};

export type AnyReferenceApi = ReferenceApi | ReferenceTypeApi | ReferenceErrorApi | ReferenceConstantApi;

export type ReferenceFile = {
  readonly $schema: string;
  readonly id: string;
  readonly api: AnyReferenceApi;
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
  // An interface drops its `I`: `IFhevm` → `fhevm`.
  if (/^I[A-Z]/.test(contractName)) return groupIdOf(contractName.slice(1));
  const prefix = ['StdFhevm', 'Lib'].find((p: string) => contractName.startsWith(p) && contractName.length > p.length);
  const name = prefix === undefined ? contractName : contractName.slice(prefix.length);

  // A leading acronym is one word: `ACL` → `acl`, `FHEVMExecutor` → `fhevmExecutor`, `HCULimit` → `hcuLimit`.
  const acronym = /^[A-Z]+(?=[A-Z][a-z]|$)/.exec(name)?.[0];
  if (acronym !== undefined && acronym.length > 1) return `${acronym.toLowerCase()}${name.slice(acronym.length)}`;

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
export type Violation = {
  readonly file?: string;
  readonly message: string;
};

export type PlanInput = {
  readonly contracts: readonly ApiContract[];
  /** The structs and enums the API sources declare. */
  readonly types?: readonly ApiType[];
  /** The custom errors the API sources declare. */
  readonly errors?: readonly ApiError[];
  /** The constants the API sources declare. */
  readonly constants?: readonly ApiConstant[];
  /** The reference files there are, parsed, by path relative to the reference folder. */
  readonly existing: ReadonlyMap<string, unknown>;
  /** The reference files that do not parse: never planned, so never overwritten. Reported by the caller. */
  readonly unreadable?: ReadonlySet<string>;
  /** The text of an example, by path relative to the package, or undefined when there is none. */
  readonly readExample: (path: string) => string | undefined;
  /** The ids whose doc was reviewed: their `reviewedApi` is set to the digest of their `api`. */
  readonly accept: ReadonlySet<string>;
  /**
   * `groups.json` of the reference, parsed: the title of each group, as `{ "encrypt": "Encryption" }`, which the doc
   * site and the export show instead of the group id. `'missing'` when the file does not exist. Undefined: not
   * checked.
   */
  readonly groupTitles?: Readonly<Record<string, unknown>> | 'missing';
  /**
   * The pages that `docs/SUMMARY.md` lists, relative to `docs/`. A `docs:<page>` link of the reference must name one.
   * Undefined: not checked.
   */
  readonly docPages?: ReadonlySet<string>;
  /** The structs of another package that the API may use, by name, with their source there: no tag, no file. */
  readonly externalTypes?: Readonly<Record<string, string>>;
  /** The ids of the constants whose value the build writes: their reference records no value. */
  readonly buildWrittenConstants?: ReadonlySet<string>;
  /** `reference/flags.json`, parsed: the flags a doc may name. Undefined: flags are not checked. */
  readonly flags?: Readonly<Record<string, unknown>>;
};

/** The file of the titles of the groups, next to the groups of the reference. */
export const GROUP_TITLES_FILE = 'groups.json';

export type Plan = {
  readonly files: readonly PlannedFile[];
  readonly violations: readonly Violation[];
};

const SYNC = "'fhevm-npm sync forge-std-doc'";

/**
 * What is wrong with the reference and the sources, and what a sync writes.
 */
export function planReferenceFiles(input: PlanInput): Plan {
  const violations: Violation[] = [];
  const files: PlannedFile[] = [];
  const unreadable = input.unreadable ?? new Set<string>();
  const tagged = _taggedFunctions(input.contracts, violations);
  const taggedTypeFiles = _taggedTypes({
    types: input.types ?? [],
    tagged,
    external: input.externalTypes ?? {},
    violations,
  });
  const taggedErrorFiles = _taggedItems({
    items: input.errors ?? [],
    what: 'error',
    violations,
  });
  const taggedConstantFiles = _taggedItems({
    items: input.constants ?? [],
    what: 'constant',
    violations,
  });
  const ids = new Set(
    [...tagged.keys(), ...taggedTypeFiles.keys(), ...taggedErrorFiles.keys(), ...taggedConstantFiles.keys()].map(
      _idOfPath,
    ),
  );
  const deprecation = {
    ids,
    deprecatedIds: _deprecatedIdsOf([
      ...[...tagged].map(([path, { functions }]: [string, TaggedGroup]) => ({
        path,
        replacements: functions.map((fn: ApiFunction) => fn.deprecatedBy),
      })),
      ...[...taggedTypeFiles, ...taggedErrorFiles, ...taggedConstantFiles].map(
        ([path, item]: [string, ApiType] | [string, ApiError] | [string, ApiConstant]) => ({
          path,
          replacements: [item.deprecatedBy],
        }),
      ),
    ]),
  };
  const context = {
    input,
    ids,
    deprecatedIds: deprecation.deprecatedIds,
    files,
    violations,
  };
  const deprecationOf = (path: string, replacements: ReadonlyArray<string | undefined>): void => {
    if (!unreadable.has(path)) {
      violations.push(
        ..._deprecationViolations({
          ...deprecation,
          path,
          replacements,
          existing: input.existing.get(path),
        }),
      );
    }
  };

  for (const [path, { functions }] of tagged)
    deprecationOf(
      path,
      functions.map((fn: ApiFunction) => fn.deprecatedBy),
    );
  for (const [path, item] of [...taggedTypeFiles, ...taggedErrorFiles, ...taggedConstantFiles]) {
    deprecationOf(path, [item.deprecatedBy]);
  }

  for (const [path, { contract, functions }] of tagged) {
    if (unreadable.has(path)) continue;
    violations.push(..._unmeteredViolations(path, functions, input.existing.get(path)));
    const name = functions[0]?.name ?? '';
    _planEntry(context, {
      path,
      schema: REFERENCE_SCHEMA,
      scaffold: () => _scaffoldApi(contract, functions),
      apiOf: (api: unknown) => (_isReferenceApi(api) ? api : undefined),
      shape: '{ contract, source, name, overloads }',
      mismatches: (api: AnyReferenceApi) =>
        _apiMismatches({
          path,
          api: api as ReferenceApi,
          contract,
          functions,
        }),
      undescribed: (api: AnyReferenceApi) => _descriptionViolations(path, api as ReferenceApi),
      example: {
        text: `${name}(`,
        verb: 'calls',
        pattern: new RegExp(`(?<![\\w$])${name}\\s*\\(`),
      },
    });
  }

  for (const [path, type] of taggedTypeFiles) {
    if (unreadable.has(path)) continue;
    _planEntry(context, {
      path,
      schema: TYPE_SCHEMA,
      scaffold: () => _scaffoldTypeApi(type),
      apiOf: (api: unknown) => (_isReferenceTypeApi(api) ? api : undefined),
      shape: '{ kind, name, source, fields, members }',
      mismatches: (api: AnyReferenceApi) => _typeMismatches(path, api as ReferenceTypeApi, type),
      undescribed: (api: AnyReferenceApi) => _typeDescriptionViolations(path, api as ReferenceTypeApi),
      example: {
        text: type.name,
        verb: 'uses',
        pattern: new RegExp(`(?<![\\w$])${type.name}(?![\\w$])`),
      },
    });
  }

  for (const [path, error] of taggedErrorFiles) {
    if (unreadable.has(path)) continue;
    _planEntry(context, {
      path,
      schema: ERROR_SCHEMA,
      scaffold: () => _scaffoldErrorApi(error),
      apiOf: (api: unknown) => (_isReferenceErrorApi(api) ? api : undefined),
      shape: '{ kind, contract, source, name, parameters }',
      mismatches: (api: AnyReferenceApi) => _errorMismatches(path, api as ReferenceErrorApi, error),
      undescribed: (api: AnyReferenceApi) =>
        (api as ReferenceErrorApi).parameters
          .filter((value: ReferenceValue) => !_nonEmptyText(value.description))
          .map((value: ReferenceValue) => ({
            file: path,
            message: `parameter '${value.name}' has no description`,
          })),
      example: {
        text: error.name,
        verb: 'uses',
        pattern: new RegExp(`(?<![\\w$])${error.name}(?![\\w$])`),
      },
    });
  }

  for (const [path, constant] of taggedConstantFiles) {
    if (unreadable.has(path)) continue;
    const buildWritten = input.buildWrittenConstants?.has(constant.apiTag ?? '') ?? false;
    _planEntry(context, {
      path,
      schema: CONSTANT_SCHEMA,
      scaffold: () =>
        _scaffoldConstantApi({
          constant,
          buildWritten,
        }),
      apiOf: (api: unknown) => (_isObject(api) && api.kind === 'constant' ? (api as ReferenceConstantApi) : undefined),
      shape: '{ kind, contract, source, name, type, value }',
      mismatches: (api: AnyReferenceApi) =>
        _constantMismatches({
          path,
          api: api as ReferenceConstantApi,
          constant,
          buildWritten,
        }),
      undescribed: () => [],
      example: {
        text: constant.name,
        verb: 'uses',
        pattern: new RegExp(`(?<![\\w$])${constant.name}(?![\\w$])`),
      },
    });
  }

  for (const id of input.accept) {
    if (!ids.has(id)) violations.push({ message: `--accept names '${id}', which no tagged API element has` });
  }

  for (const path of [...input.existing.keys(), ...unreadable]) {
    if (tagged.has(path) || taggedTypeFiles.has(path) || taggedErrorFiles.has(path) || taggedConstantFiles.has(path)) {
      continue;
    }
    const what = path.startsWith(`${TYPES_GROUP}/`) ? 'type' : 'element';
    violations.push({
      file: path,
      message: `no tagged API ${what} of forge-fhevm-std has this id: tag the ${what}, or delete the file (a breaking change)`,
    });
  }

  violations.push(
    ..._groupTitleViolations(
      input.groupTitles,
      [...ids].map((id: string) => id.split('.')[0] ?? ''),
    ),
  );

  return {
    files,
    violations,
  };
}

/**
 * Every group of the reference has a non-empty title in groups.json, and every title names a group.
 */
function _groupTitleViolations(titles: PlanInput['groupTitles'], groupsOfIds: readonly string[]): readonly Violation[] {
  if (titles === undefined) return [];
  if (titles === 'missing') {
    return [
      {
        file: GROUP_TITLES_FILE,
        message: 'the file is missing: give each group of the reference a title, as { "encrypt": "Encryption" }',
      },
    ];
  }
  const groups = [...new Set(groupsOfIds)].sort(_byCodePoint);
  const violations: Violation[] = [];
  for (const group of groups) {
    const title = titles[group];
    if (typeof title !== 'string' || title.trim() === '') {
      violations.push({
        file: GROUP_TITLES_FILE,
        message: `the group '${group}' has no title`,
      });
    }
  }
  for (const key of Object.keys(titles).sort(_byCodePoint)) {
    if (key === '$schema') continue;
    if (!groups.includes(key)) {
      violations.push({
        file: GROUP_TITLES_FILE,
        message: `'${key}' is the title of no group of the reference`,
      });
    }
  }
  return violations;
}

/**
 * What every example region of an entry holds, outside comments: the call of the function, or the name of the
 * type, as a whole identifier. `text` and `verb` word the message when it does not.
 */
type ExampleMatch = {
  readonly text: string;
  readonly verb: string;
  readonly pattern: RegExp;
};

type PlanContext = {
  readonly input: PlanInput;
  readonly ids: ReadonlySet<string>;
  /** The deprecated elements, by id, and the id of the element that replaces each one. */
  readonly deprecatedIds: ReadonlyMap<string, string>;
  readonly files: PlannedFile[];
  readonly violations: Violation[];
};

/** What one kind of reference file, a function or a type, needs for its file to be planned and checked. */
type Entry = {
  readonly path: string;
  readonly schema: string;
  /** The api of a new file, from the source, with every description empty. */
  readonly scaffold: () => AnyReferenceApi;
  /** The api of an existing file, when it has the shape the comparison can read. */
  readonly apiOf: (api: unknown) => AnyReferenceApi | undefined;
  readonly shape: string;
  readonly mismatches: (api: AnyReferenceApi) => readonly Violation[];
  readonly undescribed: (api: AnyReferenceApi) => readonly Violation[];
  /** What every example region holds: the call of the function, or the name of the type. */
  readonly example: ExampleMatch;
};

/**
 * Plans one reference file: its scaffold or its accepted review, and every violation it has.
 */
function _planEntry(context: PlanContext, entry: Entry): void {
  const { input, ids, deprecatedIds, files, violations } = context;
  const { path } = entry;
  const id = _idOfPath(path);
  const accepting = input.accept.has(id);
  const existing = input.existing.get(path);

  if (existing === undefined) {
    const content: ReferenceFile = {
      $schema: `../${entry.schema}`,
      id,
      api: entry.scaffold(),
      doc: EMPTY_DOC,
    };
    files.push({
      path,
      content,
      change: 'create',
    });
    violations.push(...entry.undescribed(content.api));
    violations.push(
      ..._completenessViolations({
        path,
        id,
        doc: content.doc,
        api: content.api,
      }),
    );
    if (accepting) {
      violations.push({
        message: `--accept ${id}: its file does not exist yet: run ${SYNC}, write the doc, then accept it`,
      });
    }
    return;
  }

  if (!_isReferenceObject(existing)) {
    violations.push({
      file: path,
      message: 'not a reference file: the file and its doc must be JSON objects: fix it by hand',
    });
    return;
  }

  const misnamed: Violation[] = [];
  if (existing.id !== id) {
    misnamed.push({
      file: path,
      message: `id is '${String(existing.id)}', but the path of the file makes it '${id}': fix the id`,
    });
  }
  if (existing.$schema !== `../${entry.schema}`) {
    misnamed.push({
      file: path,
      message: `$schema is '${String(existing.$schema)}', but a file of this kind names '../${entry.schema}': fix it`,
    });
  }

  violations.push(...misnamed);

  const doc = existing.doc as ReferenceDoc;
  const api = entry.apiOf(existing.api);
  const mismatches: readonly Violation[] =
    api === undefined
      ? [
          {
            file: path,
            message: `api is not ${entry.shape}: fix it by hand`,
          },
        ]
      : entry.mismatches(api);
  const undescribed = api === undefined ? [] : entry.undescribed(api);
  violations.push(...mismatches, ...undescribed);

  const broken = [
    ..._docViolations({
      path,
      example: entry.example,
      doc,
      ids,
      deprecatedIds,
      readExample: input.readExample,
    }),
    ..._docLinkViolations(path, doc, input.docPages),
    ..._flagViolations({
      path,
      doc,
      flags: input.flags,
      kind: _kindOf(entry.schema),
    }),
  ];

  let content = existing as unknown as ReferenceFile;
  let change: PlannedFile['change'] = 'none';
  if (accepting) {
    const refusal = _acceptRefusal({
      misnamed,
      mismatches,
      undescribed,
      broken,
      doc,
    });
    if (refusal === undefined && api !== undefined) {
      content = {
        ...content,
        doc: {
          ...doc,
          reviewedApi: apiDigest(api),
        },
      };
      change = 'update';
    } else if (refusal !== undefined) {
      violations.push({ message: `--accept ${id}: ${refusal}` });
    }
  }
  files.push({
    path,
    content,
    change,
  });

  if (api !== undefined)
    violations.push(
      ..._completenessViolations({
        path,
        id,
        doc: content.doc,
        api,
      }),
    );
  violations.push(...broken);
}

/**
 * The tagged structs and enums, by the path of their reference file. A tag that names another id is a
 * violation. So is a type a tagged function uses with no tag, or that no source of the API declares.
 */
function _taggedTypes(input: {
  readonly types: readonly ApiType[];
  readonly tagged: ReadonlyMap<string, TaggedGroup>;
  readonly external: Readonly<Record<string, string>>;
  readonly violations: Violation[];
}): Map<string, ApiType> {
  const { types, tagged, violations } = input;
  const usedBy = new Map<string, string[]>();
  for (const [path, { contract, functions }] of tagged) {
    for (const fn of functions) {
      for (const name of fn.usesTypes ?? []) {
        usedBy.set(name, [...new Set([...(usedBy.get(name) ?? []), _idOfPath(path)])]);
        if (!Object.hasOwn(input.external, name) && !types.some((type: ApiType) => type.name === name)) {
          violations.push({
            message:
              `${contract.source}:${String(fn.line)} ${contract.name}.${fn.name} uses ${name}, ` +
              'which no public source declares: declare it outside the `_` folders of pkg/src, ' +
              'or name it in FORGE_STD_EXTERNAL_TYPES',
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
      violations.push({
        message:
          `${where} ${users === undefined ? 'is declared in a public source' : `is used by ${users.join(', ')}`}, ` +
          `but has no '/// @custom:api ${id}' tag: tag it and document it in the reference`,
      });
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

/** An error or a constant: what `_taggedItems` reads of one. */
type TaggedItem = {
  readonly name: string;
  readonly container?: string;
  readonly source: string;
  readonly line: number;
  readonly apiTag?: string;
};

/**
 * The group of an error or a constant: the group of its contract, as a function's.
 */
function _itemGroup(item: TaggedItem, what: 'error' | 'constant'): string {
  return groupIdOf(item.container ?? (what === 'error' ? 'errors' : 'constants'));
}

/**
 * The tagged errors or constants, by the path of their reference file, `<group>/<Name>.json`. One with no tag,
 * or with the tag of another element, is a violation, and is left out.
 */
function _taggedItems<T extends TaggedItem>(input: {
  readonly items: readonly T[];
  readonly what: 'error' | 'constant';
  readonly violations: Violation[];
}): Map<string, T> {
  const byPath = new Map<string, T>();
  for (const item of input.items) {
    const group = _itemGroup(item, input.what);
    const id = `${group}.${item.name}`;
    const where = `${item.source}:${String(item.line)} ${input.what} ${item.name}`;
    if (item.apiTag === undefined) {
      input.violations.push({
        message: `${where} is in a public source and has no '/// @custom:api ${id}' tag: tag it and document it in the reference`,
      });
      continue;
    }
    if (item.apiTag !== id) {
      input.violations.push({
        message: `${where} is tagged '${item.apiTag}', but its reference id is '${id}': fix the tag`,
      });
      continue;
    }
    byPath.set(`${group}/${item.name}.json`, item);
  }
  return byPath;
}

/** `a function`, `an error`. */
const _withArticle = (kind: string): string => `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}`;

/**
 * The kind of element that a reference file of this schema declares.
 */
function _kindOf(schema: string): ElementKind {
  if (schema === TYPE_SCHEMA) return 'type';
  if (schema === ERROR_SCHEMA) return 'error';
  if (schema === CONSTANT_SCHEMA) return 'constant';
  return 'function';
}

type FlagViolationsParameters = {
  readonly path: string;
  readonly doc: Partial<ReferenceDoc>;
  readonly flags: Readonly<Record<string, unknown>> | undefined;
  readonly kind: ElementKind;
};

/**
 * A flag of a doc that `reference/flags.json` does not define, a flag named twice, and a flag on a kind of element
 * that it does not describe directly: a flag says something about the element itself, never about another one.
 */
function _flagViolations(params: FlagViolationsParameters): readonly Violation[] {
  const { path, doc, flags, kind } = params;

  if (flags === undefined || doc.flags === undefined) return [];
  const violations: Violation[] = [];
  doc.flags.forEach((flag: string, index: number) => {
    if (!Object.hasOwn(flags, flag)) {
      violations.push({
        file: path,
        message: `flag '${flag}' is not defined in ${FLAGS_FILE}: define it, or remove it`,
      });
    } else if (doc.flags?.indexOf(flag) !== index) {
      violations.push({
        file: path,
        message: `flag '${flag}' is named twice`,
      });
    } else {
      const appliesTo = (flags[flag] as Partial<FlagDefinition> | undefined)?.appliesTo ?? [];
      if (!appliesTo.includes(kind)) {
        violations.push({
          file: path,
          message: `flag '${flag}' describes ${appliesTo.map(_withArticle).join(' or ')}, not ${_withArticle(kind)}: remove it`,
        });
      }
    }
  });
  return violations;
}

/**
 * The `unmetered` flag of a function follows its source: the flag is there exactly when every overload invokes the
 * `unmetered` modifier. Overloads that disagree are a violation too: one page cannot say both.
 */
function _unmeteredViolations(
  path: string,
  functions: readonly ApiFunction[],
  existing: unknown,
): readonly Violation[] {
  const metered = functions.map((fn: ApiFunction) => (fn.modifiers ?? []).includes(UNMETERED_FLAG));
  const doc = _isObject(existing) && _isObject(existing.doc) ? existing.doc : undefined;
  const flagged = Array.isArray(doc?.flags) && (doc.flags as unknown[]).includes(UNMETERED_FLAG);
  if (metered.some(Boolean) && !metered.every(Boolean)) {
    return [
      {
        file: path,
        message: 'some overloads invoke `unmetered` and some do not: make them agree',
      },
    ];
  }
  const inSource = metered.length > 0 && metered.every(Boolean);
  if (existing === undefined || inSource === flagged) return [];
  return [
    {
      file: path,
      message: inSource
        ? `the source invokes \`unmetered\`, but the doc has no '${UNMETERED_FLAG}' flag: add the flag`
        : `the doc has the '${UNMETERED_FLAG}' flag, but the source does not invoke \`unmetered\`: remove the flag`,
    },
  ];
}

/**
 * The elements whose source carries a `@custom:deprecated` tag, on any overload: id → the first replacement named.
 */
function _deprecatedIdsOf(
  entries: ReadonlyArray<{
    readonly path: string;
    readonly replacements: ReadonlyArray<string | undefined>;
  }>,
): ReadonlyMap<string, string> {
  const deprecated = new Map<string, string>();
  for (const { path, replacements } of entries) {
    const replacement = replacements.find((other: string | undefined) => other !== undefined);
    if (replacement !== undefined) deprecated.set(_idOfPath(path), replacement);
  }
  return deprecated;
}

/**
 * The deprecation of an element follows its source, as the `unmetered` flag does: the doc has `deprecated` exactly
 * when the source carries a `@custom:deprecated <id>` tag, on every overload, and both name the same replacement.
 * The replacement is a tagged element of the API that is not deprecated itself, so a reader is never sent to an
 * element that is gone, or about to go.
 */
function _deprecationViolations(input: {
  readonly path: string;
  readonly replacements: ReadonlyArray<string | undefined>;
  readonly existing: unknown;
  readonly ids: ReadonlySet<string>;
  readonly deprecatedIds: ReadonlyMap<string, string>;
}): readonly Violation[] {
  const { path, replacements } = input;
  const replacement = replacements[0];
  if (replacements.some((other: string | undefined) => other !== replacement)) {
    return [
      {
        file: path,
        message: "its overloads do not agree on '@custom:deprecated': tag them all, with the same replacement",
      },
    ];
  }
  if (input.existing === undefined) return [];
  const doc = _isObject(input.existing) && _isObject(input.existing.doc) ? input.existing.doc : undefined;
  const deprecated = _isObject(doc?.deprecated) ? (doc.deprecated as Partial<ReferenceDeprecation>) : undefined;
  if (replacement === undefined) {
    return deprecated === undefined
      ? []
      : [
          {
            file: path,
            message:
              "the doc has 'deprecated', but the source has no '@custom:deprecated' tag: add the tag, or remove it",
          },
        ];
  }
  if (deprecated === undefined) {
    return [
      {
        file: path,
        message:
          `the source marks it '@custom:deprecated ${replacement}', but the doc has no 'deprecated': ` +
          'add { since, replacedBy }',
      },
    ];
  }

  const violations: Violation[] = [];
  if (deprecated.replacedBy !== replacement) {
    violations.push({
      file: path,
      message: `the doc says it is replaced by '${String(deprecated.replacedBy)}', the source by '${replacement}': make them agree`,
    });
  }
  if (!input.ids.has(replacement)) {
    violations.push({
      file: path,
      message: `it is replaced by '${replacement}', which no tagged API element has: name an element of the API`,
    });
  } else if (input.deprecatedIds.has(replacement)) {
    violations.push({
      file: path,
      message: `it is replaced by '${replacement}', which is deprecated too: name its replacement`,
    });
  }
  return violations;
}

/**
 * The page of the flags, from `reference/flags.json`: one section per flag, which the reference pages link to.
 */
export function renderFlagsPage(flags: Readonly<Record<string, FlagDefinition>>): string {
  const lines = [
    '# Flags',
    '',
    '<!-- Generated by `fhevm-npm sync forge-std-doc` from reference/flags.json. Never edit this page: edit the JSON. -->',
    '',
    'A flag marks how a test may call an element of the API. Each reference page lists the flags of its element, after',
    'its declaration, and links to the section of each flag below.',
  ];
  /**
   * A `docs:<page>` link of the JSON names a page of docs/: from docs/reference/, that page is one level up.
   */
  const oneLevelUp = (markdown: string): string => markdown.replace(/\]\(docs:/g, '](../');
  for (const [id, flag] of Object.entries(flags)) {
    const appliesTo = `Applies to ${flag.appliesTo.map(_withArticle).join(' or ')}.`;
    const warning = flag.warning === undefined ? [] : ['> [!WARNING]', `> ${oneLevelUp(flag.warning)}`, ''];
    lines.push(
      '',
      `## \`${id}\``,
      '',
      ...warning,
      oneLevelUp(flag.summary),
      '',
      oneLevelUp(flag.description),
      '',
      appliesTo,
    );
  }
  return `${lines.join('\n')}\n`;
}

function _scaffoldErrorApi(error: ApiError): ReferenceErrorApi {
  return {
    kind: 'error',
    contract: error.container ?? '',
    source: error.source,
    name: error.name,
    parameters: error.parameters.map(({ name, type }: ApiParameter) => ({
      name,
      type,
      description: '',
    })),
  };
}

function _scaffoldConstantApi(input: {
  readonly constant: ApiConstant;
  readonly buildWritten: boolean;
}): ReferenceConstantApi {
  const { constant } = input;
  return {
    kind: 'constant',
    contract: constant.container ?? '',
    source: constant.source,
    name: constant.name,
    type: constant.type,
    ...(input.buildWritten ? {} : { value: constant.value }),
  };
}

function _errorMismatches(path: string, api: ReferenceErrorApi, error: ApiError): readonly Violation[] {
  const violations: Violation[] = [];
  const differ = (message: string): number =>
    violations.push({
      file: path,
      message,
    });
  for (const [field, inSource] of [
    ['contract', error.container ?? ''],
    ['source', error.source],
    ['name', error.name],
  ] as const) {
    if (api[field] !== inSource)
      differ(`api.${field} is '${inSource}' in the source, '${api[field]}' in the reference`);
  }
  _valueMismatches(error.parameters, api.parameters, 'parameter').forEach(differ);
  return violations;
}

function _constantMismatches(input: {
  readonly path: string;
  readonly api: ReferenceConstantApi;
  readonly constant: ApiConstant;
  readonly buildWritten: boolean;
}): readonly Violation[] {
  const { path, api, constant } = input;
  const violations: Violation[] = [];
  if (input.buildWritten && api.value !== undefined) {
    violations.push({
      file: path,
      message: 'api.value must be absent: the build writes the value of this constant',
    });
  }
  const fields: ReadonlyArray<readonly ['contract' | 'source' | 'name' | 'type' | 'value', string]> = [
    ['contract', constant.container ?? ''],
    ['source', constant.source],
    ['name', constant.name],
    ['type', constant.type],
    ...(input.buildWritten ? [] : [['value', constant.value] as const]),
  ];
  for (const [field, inSource] of fields) {
    if (api[field] !== inSource) {
      violations.push({
        file: path,
        message: `api.${field} is '${inSource}' in the source, '${api[field]}' in the reference`,
      });
    }
  }
  return violations;
}

/**
 * An error api the comparison can read: its parameters are a list of objects.
 */
function _isReferenceErrorApi(value: unknown): value is ReferenceErrorApi {
  return (
    _isObject(value) && value.kind === 'error' && Array.isArray(value.parameters) && value.parameters.every(_isObject)
  );
}

/**
 * The api of a new type, from its source: its fields that are not opaque, every description empty.
 */
function _scaffoldTypeApi(type: ApiType): ReferenceTypeApi {
  return {
    kind: type.kind,
    name: type.name,
    source: type.source,
    fields: _publicFields(type).map(({ name, type: fieldType }: ApiParameter) => ({
      name,
      type: fieldType,
      description: '',
    })),
    members: type.members.map((name: string) => ({
      name,
      description: '',
    })),
  };
}

/**
 * The fields a test reads: those that do not start with `_`.
 */
function _publicFields(type: ApiType): readonly ApiParameter[] {
  return type.fields.filter((field: ApiParameter) => !field.name.startsWith('_'));
}

/**
 * Every difference between the api a type's reference file declares and the type in the source.
 */
function _typeMismatches(path: string, api: ReferenceTypeApi, type: ApiType): readonly Violation[] {
  const violations: Violation[] = [];
  const differ = (message: string): number =>
    violations.push({
      file: path,
      message,
    });

  for (const [field, inSource] of [
    ['kind', type.kind],
    ['name', type.name],
    ['source', type.source],
  ] as const) {
    if (api[field] !== inSource) {
      differ(`api.${field} is '${inSource}' in the source, '${api[field]}' in the reference`);
    }
  }
  _valueMismatches(_publicFields(type), api.fields, 'field').forEach(differ);
  const inReference = api.members.map((member: DescribedName) => member.name).join(', ');
  if (type.members.join(', ') !== inReference) {
    differ(`api.members is '${type.members.join(', ')}' in the source, '${inReference}' in the reference`);
  }

  return violations;
}

/**
 * Every field and enum value of a type's api has a description.
 */
function _typeDescriptionViolations(path: string, api: ReferenceTypeApi): readonly Violation[] {
  const missing = (values: readonly DescribedName[], what: string): readonly Violation[] =>
    values
      .filter((value: DescribedName) => !_nonEmptyText(value.description))
      .map((value: DescribedName) => ({
        file: path,
        message: `${what} '${value.name}' has no description`,
      }));

  return [...missing(api.fields, 'field'), ...missing(api.members, 'value')];
}

/**
 * A type api the comparison can read: its fields and members are lists of objects.
 */
function _isReferenceTypeApi(value: unknown): value is ReferenceTypeApi {
  const values = (list: unknown): boolean => Array.isArray(list) && list.every(_isObject);

  return _isObject(value) && values(value.fields) && values(value.members);
}

type TaggedGroup = {
  readonly contract: ApiContract;
  readonly functions: ApiFunction[];
};

/**
 * The tagged functions, by the path of their reference file. A non-private function with no tag, or with
 * the tag of another function, is a violation, and is left out.
 */
function _taggedFunctions(contracts: readonly ApiContract[], violations: Violation[]): Map<string, TaggedGroup> {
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
      const entry = byPath.get(path) ?? {
        contract,
        functions: [],
      };
      entry.functions.push(fn);
      byPath.set(path, entry);
    }
  }

  return byPath;
}

/**
 * The api of a new function, from its source, with every description left to write.
 */
function _scaffoldApi(contract: ApiContract, functions: readonly ApiFunction[]): ReferenceApi {
  const undescribed = (values: readonly ApiParameter[]): readonly ReferenceValue[] =>
    values.map(({ name, type }: ApiParameter) => ({
      name,
      type,
      description: '',
    }));

  return {
    contract: contract.name,
    source: contract.source,
    name: functions[0]?.name ?? '',
    overloads: functions.map((fn: ApiFunction) => ({
      visibility: fn.visibility,
      stateMutability: fn.stateMutability,
      parameters: undescribed(fn.parameters),
      returns: undescribed(fn.returns),
    })),
  };
}

/**
 * `encryptValues(bytes,address,address)`: the name and the parameter types, without data locations.
 */
function _overloadKey(name: string, parameters: ReadonlyArray<{ readonly type: string }>): string {
  return `${name}(${parameters.map(({ type }: { readonly type: string }) => type.replace(/\s+(memory|calldata|storage)$/, '')).join(',')})`;
}

type ApiMismatchesParameters = {
  readonly path: string;
  readonly api: ReferenceApi;
  readonly contract: ApiContract;
  readonly functions: readonly ApiFunction[];
};

/**
 * Every difference between the api a reference file declares and the tagged functions of the source.
 */
function _apiMismatches(params: ApiMismatchesParameters): readonly Violation[] {
  const { path, api, contract, functions } = params;

  const violations: Violation[] = [];
  const differ = (message: string): number =>
    violations.push({
      file: path,
      message,
    });
  const name = functions[0]?.name ?? '';

  for (const [field, inSource] of [
    ['contract', contract.name],
    ['source', contract.source],
    ['name', name],
  ] as const) {
    if (api[field] !== inSource)
      differ(`api.${field} is '${inSource}' in the source, '${api[field]}' in the reference`);
  }

  const declared = new Map(
    api.overloads.map((overload: ReferenceOverload) => [_overloadKey(name, overload.parameters), overload]),
  );
  const keys = api.overloads.map((overload: ReferenceOverload) => _overloadKey(name, overload.parameters));
  for (const key of new Set(keys.filter((candidate: string, index: number) => keys.indexOf(candidate) !== index))) {
    differ(`api.overloads declares ${key} twice: keep one`);
  }
  const sourceKeys = new Set(functions.map((fn: ApiFunction) => _overloadKey(name, fn.parameters)));

  for (const key of declared.keys()) {
    if (!sourceKeys.has(key)) {
      differ(
        `api.overloads declares ${key}, which no tagged function of the source has: ` +
          'implement it, or remove it from the reference (a breaking change)',
      );
    }
  }

  for (const fn of functions) {
    const key = _overloadKey(name, fn.parameters);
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
    _valueMismatches(fn.parameters, overload.parameters, 'parameter').forEach((text: string) =>
      differ(`${key}: ${text}`),
    );
    _valueMismatches(fn.returns, overload.returns, 'return value').forEach((text: string) => differ(`${key}: ${text}`));
  }

  return violations;
}

function _valueMismatches(
  inSource: readonly ApiParameter[],
  inReference: readonly ReferenceValue[],
  what: string,
): readonly string[] {
  if (inSource.length !== inReference.length) {
    return [`${String(inSource.length)} ${what}(s) in the source, ${String(inReference.length)} in the reference`];
  }
  const text = ({ name, type }: { readonly name: string; readonly type: string }): string =>
    `${type}${name === '' ? '' : ` ${name}`}`;

  return inSource.flatMap((value: ApiParameter, index: number) => {
    const declared = inReference[index];
    if (declared === undefined || (value.name === declared.name && value.type === declared.type)) return [];
    return [`${what} ${String(index + 1)} is '${text(value)}' in the source, '${text(declared)}' in the reference`];
  });
}

/**
 * Every parameter and return value of the api has a description.
 */
function _descriptionViolations(path: string, api: ReferenceApi): readonly Violation[] {
  return api.overloads.flatMap((overload: ReferenceOverload) => {
    const key = _overloadKey(api.name, overload.parameters);
    const missing = (values: readonly ReferenceValue[], what: string): readonly Violation[] =>
      values.flatMap((value: ReferenceValue, index: number) => {
        if (_nonEmptyText(value.description)) return [];
        // An unnamed value, such as most return values, is named by its position.
        const which = value.name === '' ? String(index + 1) : `'${value.name}'`;
        return [
          {
            file: path,
            message: `${key}: ${what} ${which} has no description`,
          },
        ];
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
    .update(_canonical(_withoutDescriptions(api)))
    .digest('base64')}`;
}

function _withoutDescriptions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(_withoutDescriptions);
  if (!_isObject(value)) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]: [string, unknown]) => key !== 'description')
      .map(([key, inner]: [string, unknown]) => [key, _withoutDescriptions(inner)]),
  );
}

/**
 * Why `--accept` cannot record a review, or undefined when it can: the reviewer read a complete doc, whose
 * examples and links resolve, next to an api that matches the source.
 */
function _acceptRefusal(input: {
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
    !_nonEmptyText(doc.summary) ||
    !_nonEmptyText(doc.description) ||
    !_nonEmptyArray(doc.examples)
  ) {
    return 'its doc is incomplete: write its summary, description, examples and every parameter and return description first';
  }

  return undefined;
}

/**
 * Every function is documented, with at least one example, and its doc was reviewed against its current
 * api. A changed api, a new function and an empty doc all fail here, on every pull request.
 */
function _completenessViolations(input: {
  readonly path: string;
  readonly id: string;
  readonly doc: ReferenceDoc;
  readonly api: AnyReferenceApi;
}): readonly Violation[] {
  const { path: file, id, doc } = input;
  const violations: Violation[] = [];
  const accept = `run 'fhevm-npm sync forge-std-doc --accept ${id}'`;

  if (!_nonEmptyText(doc.summary))
    violations.push({
      file,
      message: 'doc.summary is empty',
    });
  if (!_nonEmptyText(doc.description))
    violations.push({
      file,
      message: 'doc.description is empty',
    });
  if (!_nonEmptyArray(doc.examples)) {
    violations.push({
      file,
      message: 'doc.examples is empty: every page shows at least one compiled example',
    });
  }
  if (doc.reviewedApi === undefined) {
    violations.push({
      file,
      message: `the doc was never reviewed against this api: update it, then ${accept}`,
    });
  } else if (doc.reviewedApi !== apiDigest(input.api)) {
    violations.push({
      file,
      message: `its api changed since its doc was reviewed: update the doc, then ${accept}`,
    });
  }

  return violations;
}

const _nonEmptyText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';
const _nonEmptyArray = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

function _isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A parsed file whose top level and `doc` are objects: what the plan can read without guessing.
 */
function _isReferenceObject(value: unknown): value is Record<string, unknown> & { readonly doc: object } {
  return _isObject(value) && _isObject(value.doc);
}

/**
 * An api the comparison can read: its overloads, parameters and return values are lists of objects.
 */
function _isReferenceApi(value: unknown): value is ReferenceApi {
  const values = (list: unknown): boolean => Array.isArray(list) && list.every(_isObject);

  return (
    _isObject(value) &&
    Array.isArray(value.overloads) &&
    value.overloads.every(
      (overload: unknown) => _isObject(overload) && values(overload.parameters) && values(overload.returns),
    )
  );
}

function _idOfPath(path: string): string {
  return path.replace(/\.json$/, '').replace('/', '.');
}

/**
 * Sorts by code point, so that a digest does not depend on the locale of the machine.
 */
function _byCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function _canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(_canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).sort(([a]: [string, unknown], [b]: [string, unknown]) => _byCodePoint(a, b));
    return `{${entries.map(([key, inner]: [string, unknown]) => `${JSON.stringify(key)}:${_canonical(inner)}`).join(',')}}`;
  }

  // `undefined` has no JSON text; a missing value digests as `null`.
  return value === undefined ? 'null' : JSON.stringify(value);
}

type DocViolationsInput = {
  readonly path: string;
  /** What every example region holds, and the verb of the message when it does not. */
  readonly example: ExampleMatch;
  readonly doc: ReferenceDoc;
  readonly ids: ReadonlySet<string>;
  /** The deprecated elements, by id, and the id of the element that replaces each one. */
  readonly deprecatedIds: ReadonlyMap<string, string>;
  readonly readExample: (path: string) => string | undefined;
};

/**
 * A link to a function that has no file, or an example that cannot be quoted or does not call the
 * function. The doc is written by hand, so its shape is checked here too, before it is read.
 */
/**
 * A `docs:<page>` link names a page of the doc of the product, as `docs:concepts/sdk-functions-and-cheatcodes.md`. The
 * site and the export turn the link into the URL of the page; the page must be one that `docs/SUMMARY.md` lists.
 */
function _docLinkViolations(
  file: string,
  doc: ReferenceDoc,
  pages: ReadonlySet<string> | undefined,
): readonly Violation[] {
  if (pages === undefined) return [];
  const callouts: readonly unknown[] = Array.isArray(doc.callouts) ? doc.callouts : [];
  const texts = [
    doc.summary,
    doc.description,
    ...callouts.map((callout: unknown) => (_isObject(callout) ? callout.markdown : undefined)),
  ].filter((text: unknown): text is string => typeof text === 'string');
  const violations: Violation[] = [];
  for (const text of texts) {
    for (const [, page] of text.matchAll(/\]\(docs:([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (page !== undefined && !pages.has(page)) {
        violations.push({
          file,
          message: `links to docs:${page}, which docs/SUMMARY.md does not list`,
        });
      }
    }
  }
  return violations;
}

function _docViolations(input: DocViolationsInput): readonly Violation[] {
  const violations: Violation[] = [];
  const { path: file, doc } = input;
  const related: readonly unknown[] = Array.isArray(doc.related) ? doc.related : [];
  const examples: readonly unknown[] = Array.isArray(doc.examples) ? doc.examples : [];

  related.forEach((id: unknown, index: number) => {
    if (typeof id !== 'string') {
      violations.push({
        file,
        message: `doc.related[${String(index)}] is not a function id`,
      });
    } else if (!input.ids.has(id)) {
      violations.push({
        file,
        message: `related names '${id}', which no reference file holds`,
      });
    } else if (input.deprecatedIds.has(id)) {
      const replacement = input.deprecatedIds.get(id) ?? '';
      violations.push({
        file,
        message: `related names '${id}', which is deprecated: name its replacement '${replacement}'`,
      });
    }
  });

  /**
   * A Not OK example shows the wrong call on purpose: it may skip the element, when another example of the page calls
   * it.
   */
  const isNotOk = (example: unknown): boolean =>
    _isObject(example) && typeof example.title === 'string' && example.title.startsWith('Not OK');
  const calls = (example: unknown): boolean => {
    if (!_isObject(example) || typeof example.path !== 'string' || typeof example.region !== 'string') return false;
    const text = input.readExample(example.path);
    const code = text === undefined ? undefined : regionOf(text, example.region);
    return code !== undefined && input.example.pattern.test(_withoutComments(code));
  };
  const anotherCalls = (index: number): boolean =>
    examples.some((other: unknown, at: number) => at !== index && !isNotOk(other) && calls(other));

  examples.forEach((example: unknown, index: number) => {
    if (!_isObject(example) || typeof example.path !== 'string' || typeof example.region !== 'string') {
      violations.push({
        file,
        message: `doc.examples[${String(index)}] is not { path, region }`,
      });
      return;
    }
    const { path, region } = example as {
      readonly path: string;
      readonly region: string;
    };
    const text = input.readExample(path);
    const code = text === undefined ? undefined : regionOf(text, region);
    if (text === undefined) {
      violations.push({
        file,
        message: `example '${path}' does not exist`,
      });
    } else if (code === undefined) {
      violations.push({
        file,
        message: `example '${path}' has no '// [!region ${region}]' … '// [!endregion ${region}]'`,
      });
    } else if (!input.example.pattern.test(_withoutComments(code)) && !(isNotOk(example) && anotherCalls(index))) {
      violations.push({
        file,
        message: `example '${path}' region '${region}' never ${input.example.verb} ${input.example.text}`,
      });
    }
  });

  return violations;
}

/**
 * Solidity without its comments, so that an example only mentioning a function in a comment fails.
 */
function _withoutComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

/**
 * The lines between `// [!region <name>]` and `// [!endregion <name>]`, without the markers, dedented by
 * their common indentation. Undefined when the region is missing.
 */
export function regionOf(text: string, region: string): string | undefined {
  const lines = text.split('\n');
  const start = lines.findIndex((line: string) => line.trim() === `// [!region ${region}]`);
  const end = lines.findIndex(
    (line: string, index: number) => index > start && line.trim() === `// [!endregion ${region}]`,
  );
  if (start === -1 || end === -1) return undefined;

  const body = lines.slice(start + 1, end);
  const indent = Math.min(
    ...body.filter((line: string) => line.trim() !== '').map((line: string) => line.length - line.trimStart().length),
  );

  return body.map((line: string) => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n');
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
  for (const path of _referenceFilePaths(referenceDirectory)) {
    try {
      existing.set(path, JSON.parse(readFileSync(join(referenceDirectory, path), 'utf8')));
    } catch (error) {
      unreadable.add(path);
      const reason = error instanceof Error ? error.message : String(error);
      violations.push({
        file: path,
        message: `not valid JSON (${reason}): fix it by hand`,
      });
    }
  }

  const titlesFile = join(referenceDirectory, GROUP_TITLES_FILE);
  let groupTitles: Readonly<Record<string, unknown>> | 'missing' = 'missing';
  if (existsSync(titlesFile)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(titlesFile, 'utf8'));
      if (_isObject(parsed)) groupTitles = parsed;
      else
        violations.push({
          file: GROUP_TITLES_FILE,
          message: 'not an object of titles: fix it by hand',
        });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      violations.push({
        file: GROUP_TITLES_FILE,
        message: `not valid JSON (${reason}): fix it by hand`,
      });
      groupTitles = {};
    }
  }

  const summary = join(packageDirectory, 'docs', 'SUMMARY.md');
  const docPages = new Set(
    existsSync(summary)
      ? [...readFileSync(summary, 'utf8').matchAll(/\]\(([^)#\s]+\.md)\)/g)].map(
          (match: RegExpExecArray) => match[1] ?? '',
        )
      : [],
  );

  const flagsFile = join(referenceDirectory, FLAGS_FILE);
  const flags = existsSync(flagsFile)
    ? (JSON.parse(readFileSync(flagsFile, 'utf8')) as Readonly<Record<string, FlagDefinition>>)
    : undefined;

  const plan = planReferenceFiles({
    contracts: api.contracts,
    types: api.types,
    errors: api.errors ?? [],
    constants: api.constants ?? [],
    ...(flags === undefined ? {} : { flags }),
    existing,
    unreadable,
    groupTitles,
    docPages,
    externalTypes: FORGE_STD_EXTERNAL_TYPES,
    buildWrittenConstants: new Set(FORGE_STD_BUILD_WRITTEN_CONSTANTS),
    accept: new Set(input.check ? [] : input.accept),
    readExample: (path: string) => {
      const file = join(packageDirectory, path);
      return existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : undefined;
    },
  });
  violations.push(...plan.violations);
  const invalid = _schemaViolations(referenceDirectory, plan.files);
  violations.push(...invalid);
  const invalidFiles = new Set(invalid.map((violation: Violation) => violation.file));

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
      violations.push({
        file: file.path,
        message: `missing: run ${SYNC} to scaffold it`,
      });
      continue;
    }
    const target = join(referenceDirectory, file.path);
    mkdirSync(dirname(target), { recursive: true });
    const config = (await resolveConfig(target)) ?? {};
    writeFileSync(
      target,
      await format(JSON.stringify(file.content), {
        ...config,
        filepath: target,
      }),
    );
  }

  if (flags !== undefined) {
    const page = join(packageDirectory, FLAGS_PAGE);
    const rendered = renderFlagsPage(flags);
    const current = existsSync(page) ? readFileSync(page, 'utf8') : undefined;
    if (current !== rendered) {
      if (input.check)
        violations.push({ message: `${FORGE_STD_PACKAGE}/${FLAGS_PAGE} is not the generated page: run ${SYNC}` });
      else writeFileSync(page, rendered);
    }
  }

  return {
    referenceDirectory,
    files: plan.files,
    violations: [
      ...api.violations.map((violation: string) => `${FORGE_STD_PACKAGE}/${violation}`),
      ...violations.map((violation: Violation) =>
        violation.file === undefined
          ? _sourceViolation(violation.message)
          : `${fromRoot}/${violation.file}: ${violation.message}`,
      ),
    ],
  };
}

/**
 * A violation that starts with a source path of the package is printed from the workspace root.
 */
function _sourceViolation(message: string): string {
  return message.startsWith('pkg/') ? `${FORGE_STD_PACKAGE}/${message}` : message;
}

/**
 * Every reference file, relative to the reference folder, with `/`: `<group>/<function>.json`.
 */
function _referenceFilePaths(referenceDirectory: string): readonly string[] {
  if (!existsSync(referenceDirectory)) return [];

  return readdirSync(referenceDirectory, { withFileTypes: true })
    .filter((entry: Dirent) => entry.isDirectory())
    .flatMap((group: Dirent) =>
      readdirSync(join(referenceDirectory, group.name))
        .filter((file: string) => file.endsWith('.json'))
        .map((file: string) =>
          relative(referenceDirectory, join(referenceDirectory, group.name, file))
            .split(sep)
            .join('/'),
        ),
    )
    .sort();
}

/**
 * Every file against its schema: `type.schema.json` in the types group, `function.schema.json` elsewhere.
 */
function _schemaViolations(referenceDirectory: string, files: readonly PlannedFile[]): readonly Violation[] {
  const ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictRequired: false,
    strictTypes: false,
  });
  const validators = new Map<string, ValidateFunction | undefined>();
  const validatorOf = (schema: string): ValidateFunction | undefined => {
    if (!validators.has(schema)) {
      const schemaFile = join(referenceDirectory, schema);
      validators.set(
        schema,
        existsSync(schemaFile) ? ajv.compile(JSON.parse(readFileSync(schemaFile, 'utf8')) as SchemaObject) : undefined,
      );
    }
    return validators.get(schema);
  };

  return files.flatMap((file: PlannedFile) => {
    // Read from disk as it is, whatever the type says: the file can have no $schema.
    const { $schema }: { readonly $schema?: unknown } = file.content;
    const named = String($schema).replace(/^\.\.\//, '');
    const kinds = [REFERENCE_SCHEMA, TYPE_SCHEMA, ERROR_SCHEMA, CONSTANT_SCHEMA];
    const schema = kinds.includes(named)
      ? named
      : file.path.startsWith(`${TYPES_GROUP}/`)
        ? TYPE_SCHEMA
        : REFERENCE_SCHEMA;
    const validate = validatorOf(schema);
    if (validate === undefined)
      return [
        {
          file: schema,
          message: 'missing, so no reference file can be validated',
        },
      ];
    return validate(file.content)
      ? []
      : (validate.errors ?? []).map((error: ErrorObject) => ({
          file: file.path,
          message: `${error.instancePath === '' ? '/' : error.instancePath} ${error.message ?? 'does not match the schema'}`,
        }));
  });
}
