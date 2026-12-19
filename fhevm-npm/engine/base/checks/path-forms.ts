import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import { parseNpmManifest } from '../../manifest.ts';
import { toolDirName } from '../paths.ts';

// TOPOR-02 (rules/topology/rules/entries/TOPOR-02.md): the path fields of the workspace manifest, its schema and its
// loader agree on the four path patterns. The schema alone: every string field is a path field with a $ref to a path
// pattern, or listed as not a path (TOPOR-02.2). When the manifest loads: each path field gets probe values, the schema
// (ajv) and the loader judge them, and each verdict is compared with the field's pattern (TOPOR-02.2, TOPOR-02.3); a
// field of a package entry is probed on one entry of each kind that holds it. Every manifest value is checked against
// its pattern (TOPOR-02.4). The manifest as written is judged against the schema (TOPOR-02.1) and, when it does not
// load, against the loader: each rejection goes to its owner (TOPOR-02.3, TOPOR-02.5, TOPOR-02.6 or another rule), and
// TOPOR-02.2 and TOPOR-02.3 are not decided.

type Key = string | number;
type Path = readonly Key[];
type FormName = 'packageKey' | 'prefixedRelativePath' | 'unprefixedRelativePath' | 'filename';

/** One finding: the rule that owns it (a sub-rule of TOPOR-02, or another rule), where, and what. */
export type PathFormsFinding = {
  readonly id: string;
  readonly where: string;
  readonly message: string;
};

export type PathFormsResult = {
  readonly findings: readonly PathFormsFinding[];
  /** Why TOPOR-02, or a part of it, is not decided. */
  readonly undecided: readonly string[];
};

export type PathFormsInput = {
  readonly manifest: unknown;
  readonly schema: unknown;
  /** The source of the loader, which holds the messages of its form checks. */
  readonly loaderSource: string;
  /** The loader: throws on a document it rejects. */
  readonly parse?: (document: unknown) => void;
};

/** The schema of the workspace manifest, from the workspace root. */
export const PATH_FORMS_SCHEMA_FILE = `${toolDirName}/schemas/npm-manifest.schema.json`;

/** The loader, from the validator's repository. */
export const PATH_FORMS_LOADER_FILE = `${toolDirName}/engine/manifest.ts`;

const SEGMENT = '(?!\\.{1,2}(?:/|$))[A-Za-z0-9._-]+';

/** The four path patterns of TOPOR-02. */
const FORM: Readonly<Record<FormName, RegExp>> = {
  packageKey: new RegExp(`^\\.(?:/${SEGMENT})*$`),
  prefixedRelativePath: new RegExp(`^\\.(?:/${SEGMENT})+$`),
  unprefixedRelativePath: new RegExp(`^${SEGMENT}(?:/${SEGMENT})*$`),
  filename: /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/,
};

const PROBES: readonly string[] = [
  '.',
  './a',
  './a/b',
  './a.b/c-d_e',
  'a',
  'a/b',
  'a.b',
  '.x',
  './.x',
  './a/..',
  './..',
  './a/./b',
  '../a',
  'a/..',
  '..',
  './a//b',
  './a/',
  '/a',
  'a b',
  './é',
  '',
  './a\\b',
  './/a',
  './.mjs',
];

type Owner = readonly [RegExp, (value: unknown, manifest: unknown) => string];

/**
 * The loader's rules between fields, each with the rule that owns it: a rejection with one of these messages is not
 * about the form of the value. Any other rejection of a value that the pattern accepts is a finding of TOPOR-02.3.
 * An owner may depend on the manifest: a memberOf naming a key of another kind is TOPOR-03.5, one naming no key
 * TOPOR-01.4.
 */
const OWNERS: readonly Owner[] = [
  [/is not a manifest package/, () => 'TOPOR-01.4'],
  [
    /is not a workspace-root entry/,
    (value: unknown, manifest: unknown) =>
      get(manifest, ['packages', String(value)]) === undefined ? 'TOPOR-01.4' : 'TOPOR-03.5',
  ],
  [/a member must live inside its installation root/, () => 'TOPOR-03.5'],
  [
    /must be a workspace member|cannot be a workspace member|is an installation root, never a member/,
    () => 'TOPOR-03.3',
  ],
  [/is not a dev package|does not live under|the previous generation must differ/, () => 'NR-87'],
  [/does not support (?:ESM|CJS)/, () => 'NR-54'],
  // A vendored element that breaks its declaration, not a field's form: VENDR-01.1.
  [
    /only a pinned copy can take its content from a deployed tree|deployedFromOlder needs deployed|is listed in two elements of deployedFromOlder|only a local \(in-repository\) copy can be renamed|must name a file listed in `files`|renames a file to its own name|two destination files name the same source file/,
    () => 'VENDR-01.1',
  ],
  // Checks of one entry that JSON Schema cannot state: TOPOR-02.6.
  [
    /a package cannot consume itself|cannot be both required and excluded|is not listed in dependencies\.forbidden/,
    () => 'TOPOR-02.6',
  ],
];

const BETWEEN_FIELDS: readonly RegExp[] = OWNERS.map(([message]) => message);

/**
 * The blocks of `vendoredElement` that state VENDR-01.1: `dependentRequired` and the two `if`/`then` of its `allOf`.
 * ajv writes a `schemaPath` from the `$ref` target, so the instance path says which definition it is.
 */
const VENDORED_DECLARATION_BLOCK = /^#\/(?:allOf|dependentRequired)\b/;

function isVendoredDeclarationError(error: SchemaError): boolean {
  return (
    error.path.length === 4 &&
    error.path[0] === 'packages' &&
    error.path[2] === 'vendored' &&
    VENDORED_DECLARATION_BLOCK.test(error.schemaPath)
  );
}

/** Every path field that the probes know, with its pattern: each must be probed at least once. */
const FIELD_FORM: Readonly<Record<string, FormName>> = {
  'packages keys': 'packageKey',
  'generations keys': 'unprefixedRelativePath',
  'generations.*.current': 'packageKey',
  'generations.*.previous.path': 'packageKey',
  'generations.*.previous.origin.differs[]': 'unprefixedRelativePath',
  'docs.products keys': 'packageKey',
  'docs.products.*.generator': 'prefixedRelativePath',
  'inventory.exclude[]': 'prefixedRelativePath',
  'tarballs.relPath': 'prefixedRelativePath',
  memberOf: 'prefixedRelativePath',
  dependencyGroup: 'unprefixedRelativePath',
  publishedRelPath: 'prefixedRelativePath',
  'consumerTests.cjs[]': 'prefixedRelativePath',
  'consumerTests.esm[]': 'prefixedRelativePath',
  'vendored[].relPath': 'prefixedRelativePath',
  'vendored[].source when a string': 'prefixedRelativePath',
  'vendored[].source.from': 'unprefixedRelativePath',
  'vendored[].source.exclude[]': 'unprefixedRelativePath',
  'vendored[].deployed.from': 'unprefixedRelativePath',
  'vendored[].deployed.folders[]': 'filename',
  'vendored[].deployedFromOlder[].files[]': 'unprefixedRelativePath',
  'vendored[].files[]': 'filename',
  'vendored[].renamed keys': 'filename',
  'vendored[].renamed values': 'filename',
  'vendored[].rewrites[].file': 'filename',
  'generated[].relPath': 'prefixedRelativePath',
};

/**
 * Lists every manifest schema string field known to TOPOR-02, one line per field:
 * `<field>: <path pattern>` for TOPOD-16 path fields, and `<schema pointer>: not a path` for non-path string fields.
 */
export function listPathFields(): readonly string[] {
  const pathLines = Object.entries(FIELD_FORM)
    .map(([field, form]) => `${field}: ${form}`)
    .sort();
  const nonPathLines = [...NOT_PATHS].sort().map((pointer) => `${pointer}: not a path`);
  return [...pathLines, ...nonPathLines];
}

const PATH_DEFS: ReadonlySet<string> = new Set(Object.keys(FORM).map((name) => `#/$defs/${name}`));

/**
 * The string fields of the schema that are not paths. The pointers are those of the schema: a restructured schema
 * fails TOPOR-02.2 until the list follows it.
 */
const NOT_PATHS: ReadonlySet<string> = new Set([
  '#/properties/dependencies/properties/forbidden/items',
  '#/properties/dependencies/properties/pinned/additionalProperties',
  '#/properties/dependencies/properties/pinned (keys)',
  '#/properties/foundry/properties/version',
  '#/properties/envVarNames/items',
  '#/properties/toolEnvVarNames/items',
  '#/$defs/packageJsonFieldName',
  '#/$defs/pinnedSource/properties/repository',
  '#/$defs/pinnedSource/properties/tag',
  '#/$defs/pinnedSource/properties/commit',
  '#/$defs/pinnedSource/properties/digest',
  '#/$defs/generatedElement/properties/by',
  '#/$defs/generatedElement/properties/versionPattern',
  '#/$defs/vendoredElement/properties/note',
  '#/$defs/vendoredElement/properties/rewrites/items/properties/from',
  '#/$defs/vendoredElement/properties/rewrites/items/properties/to',
  '#/$defs/package/properties/name',
  '#/$defs/package/properties/dependencyExceptions/items',
  '#/$defs/package/properties/note',
  '#/$defs/package/allOf/1/then/properties/name',
  '#/$defs/deployed/properties/repository',
  '#/$defs/deployed/properties/tag',
  '#/$defs/deployed/properties/commit',
  '#/$defs/deployedFromOlder/properties/tag',
  '#/$defs/deployedFromOlder/properties/commit',
  '#/$defs/previousGeneration/properties/origin/oneOf/1/properties/repository',
  '#/$defs/previousGeneration/properties/origin/oneOf/1/properties/branch',
  '#/$defs/previousGeneration/properties/origin/oneOf/1/properties/pin/properties/commit',
  '#/$defs/previousGeneration/properties/origin/oneOf/1/properties/pin/properties/tag',
  '#/$defs/npmDestination/properties/since',
  '#/$defs/gitDestination/properties/repository',
  '#/$defs/gitDestination/properties/history/properties/since/oneOf/1',
  '#/$defs/gitDestination/properties/sync/properties/base/oneOf/1',
  '#/$defs/gitDestination/properties/sync/properties/baseSource/oneOf/1',
  '#/$defs/soldeerDestination/properties/name',
  '#/$defs/soldeerDestination/properties/since/oneOf/1',
  '#/$defs/packageJsonKindPolicy/properties/license',
  '#/properties/vendoring/properties/packageJsonField/items',
  '#/properties/versioning/properties/neverReleasedGenerations/items',
  '#/properties/versioning/properties/derivedVersionSpots/items/properties/file',
  '#/properties/versioning/properties/derivedVersionSpots/items/properties/dependency',
  '#/properties/versioning/properties/derivedVersionSpots/items/properties/syncCommand',
  '#/properties/consumerTests/properties/resolutionProbes/items/properties/package',
  '#/properties/consumerTests/properties/resolutionProbes/items/properties/moduleResolution',
  '#/properties/consumerTests/properties/resolutionProbes/items/properties/testFile',
  '#/properties/lockfiles/properties/supplyChainGuard/properties/tool',
  '#/properties/lockfiles/properties/supplyChainGuard/properties/malwareListUrl',
  '#/properties/lockfiles/properties/supplyChainGuard/properties/exclusionsEnvVar',
  '#/properties/lockfiles/properties/supplyChainGuard/properties/checkCommand',
  '#/properties/tooling/properties/unaggregatedGenerators/items',
  '#/properties/tooling/properties/exportManifestFile',
  '#/properties/tooling/properties/forbiddenTools/items',
  '#/properties/tooling/properties/testPorts/properties/configPath',
  '#/properties/tooling/properties/testPorts/properties/staticGroups/items',
  '#/properties/documentation/properties/externalTarget',
  '#/properties/documentation/properties/externalBaseUrl',
  // The globs of git.destinationOnly are not path fields (DISTR-01).
  '#/$defs/relativeGlob',
]);

/** Keywords that define no field: an `if` only tests a value. */
const SKIPPED_KEYWORDS: ReadonlySet<string> = new Set([
  'enum',
  'const',
  'examples',
  'default',
  'description',
  '$comment',
  'if',
]);

const COMBINATORS: ReadonlySet<string> = new Set([
  'if',
  'then',
  'else',
  'oneOf',
  'anyOf',
  'allOf',
  'not',
  'propertyNames',
]);

/**
 * TOPOR-02 on the files of a workspace: its manifest and schema, and the loader of the validator's repository.
 * A file that cannot be read throws: not decided.
 */
export function inspectPathFormsInWorkspace(workspaceRoot: string, validatorRoot: string): PathFormsResult {
  const text = readFileSync(join(workspaceRoot, 'npm-manifest.json'), 'utf8');
  let manifest: unknown;
  try {
    manifest = JSON.parse(text) as unknown;
    if (!isObject(manifest)) throw new Error('not an object');
  } catch (error) {
    return {
      findings: [{ id: 'TOPOR-02.1', where: 'npm-manifest.json', message: `not a JSON object (${messageOf(error)})` }],
      undecided: ['the manifest is not a JSON object, so TOPOR-02.2 to TOPOR-02.6 are not decided'],
    };
  }

  return inspectPathForms({
    manifest,
    schema: JSON.parse(readFileSync(join(workspaceRoot, PATH_FORMS_SCHEMA_FILE), 'utf8')) as unknown,
    loaderSource: readFileSync(join(validatorRoot, PATH_FORMS_LOADER_FILE), 'utf8'),
  });
}

type Context = {
  readonly manifest: unknown;
  readonly validate: ValidateFunction;
  readonly parse: (document: unknown) => void;
  readonly formMessages: ReadonlySet<string>;
  readonly findings: PathFormsFinding[];
};

/** TOPOR-02 on a manifest, its schema and its loader. */
export function inspectPathForms(input: PathFormsInput): PathFormsResult {
  let validate: ValidateFunction;
  try {
    // The options of `check json-schemas`, so that both accept the same schemas.
    validate = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false }).compile(
      input.schema as object,
    );
  } catch (error) {
    return {
      findings: [
        { id: 'TOPOR-02.1', where: PATH_FORMS_SCHEMA_FILE, message: `not a valid JSON Schema (${messageOf(error)})` },
      ],
      undecided: ['the schema does not compile, so TOPOR-02.2 to TOPOR-02.6 are not decided'],
    };
  }

  const context: Context = {
    manifest: input.manifest,
    validate,
    parse: input.parse ?? ((document: unknown) => parseNpmManifest(document)),
    formMessages: formMessages(input.loaderSource),
    findings: [],
  };
  const loadError = rejection(context.parse, input.manifest);
  const fields = loadError === undefined ? probedFields(input.manifest) : [];
  for (const field of fields) {
    if (FIELD_FORM[field.field] !== field.form) throw new Error(`field table out of step: ${field.field}`);
  }

  schemaCoverage(context, input.schema);
  const probed = probeFields(context, fields);
  const values = manifestValues(input.manifest);
  const bad = values.filter((value) => !matches(value));
  for (const value of bad) {
    context.findings.push({
      id: 'TOPOR-02.4',
      where: `${zodPath(value.path)} (${FIELD_FORM[value.field]}${value.extra ? ` and ${value.extra}` : ''})`,
      message: `'${value.value}'`,
    });
  }
  manifestAsWritten({ context, values, bad, loadError });

  if (loadError !== undefined) {
    return {
      findings: context.findings,
      undecided: [
        `the manifest does not load, so TOPOR-02.2 and TOPOR-02.3 are not probed: ${loadError.trim().split('\n')[0]}`,
      ],
    };
  }
  return {
    findings: context.findings,
    undecided: Object.keys(FIELD_FORM)
      .filter((field) => !probed.has(field) && definedBySchema(field, input.schema))
      .map((field) => `${field}: not probed, the manifest has no instance of it`),
  };
}

/**
 * Whether the schema defines a field, so that it must be probed. The docs fields come with PR #298 (TOPOI-03): until
 * the schema defines `docs`, they are no field of the manifest, and their absence leaves TOPOR-02 decided.
 */
function definedBySchema(field: string, schema: unknown): boolean {
  return !field.startsWith('docs.') || get(schema, ['properties', 'docs']) !== undefined;
}

/**
 * The loader's messages about the form of a value: the message of each `.regex(…, '…')` in its source, and zod's
 * message on a key. Only these can make a finding of TOPOR-02.3.
 */
function formMessages(loaderSource: string): ReadonlySet<string> {
  const regexCalls = loaderSource.matchAll(
    /\.regex\(\s*(?:\/(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\n[])+\/[a-z]*|[A-Z_]+)\s*,\s*'([^']+)'/g,
  );
  return new Set(['Invalid key in record', ...[...regexCalls].map((match) => match[1] ?? '')]);
}

// ---------------------------------------------------------------------------------------------------------------
// TOPOR-02.2, coverage: every string field of the schema is a path field that takes its pattern by $ref to one of the
// four path $defs, or is listed as not a path. A string field is a string node with no $ref, and the keys of a map (an
// object with additionalProperties or patternProperties) unless propertyNames gives them a $ref. enum and const
// strings are never paths.

function schemaCoverage(context: Context, schema: unknown): void {
  const unusedNotPaths = new Set(NOT_PATHS);
  const judgeField = (field: string, what: string): void => {
    if (NOT_PATHS.has(field)) {
      unusedNotPaths.delete(field);
      return;
    }
    context.findings.push({
      id: 'TOPOR-02.2',
      where: field,
      message: `${what}; give it a $ref to one of the four path $defs, or list it as not a path`,
    });
  };

  const walk = (node: unknown, pointer: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item: unknown, index: number) => walk(item, `${pointer}/${index}`));
      return;
    }
    if (!isObject(node) || PATH_DEFS.has(pointer)) return;

    const types = [node['type']].flat();
    if (
      node['$ref'] === undefined &&
      types.includes('string') &&
      node['enum'] === undefined &&
      node['const'] === undefined
    ) {
      const pattern = node['pattern'];
      judgeField(
        pointer,
        `a string field with ${pattern === undefined ? 'no pattern' : `a pattern of its own, '${String(pattern)}'`}`,
      );
    }
    const additional = node['additionalProperties'];
    const isMap = (additional !== undefined && additional !== false) || Boolean(node['patternProperties']);
    const keysRef = get(node, ['propertyNames', '$ref']);
    if (isMap && !(typeof keysRef === 'string' && PATH_DEFS.has(keysRef)))
      judgeField(`${pointer} (keys)`, 'keys with no $ref');
    for (const [keyword, child] of Object.entries(node)) {
      if (!SKIPPED_KEYWORDS.has(keyword)) walk(child, `${pointer}/${keyword}`);
    }
  };

  walk(schema, '#');
  for (const field of unusedNotPaths) {
    context.findings.push({
      id: 'TOPOR-02.2',
      where: field,
      message: 'listed as not a path, but the schema has no such string field',
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// TOPOR-02.2 and 02.3, probes.

type ProbedField = {
  readonly field: string;
  readonly kind: string;
  readonly form: FormName;
  readonly path: readonly (Key | undefined)[];
  /** The probe is a key under `path`, with `value(document)` as its value. */
  readonly key?: boolean;
  readonly value?: (document: unknown) => unknown;
  /** Probe → a value that meets the further pattern. */
  readonly wrap?: (probe: string) => string;
  /** The further pattern. */
  readonly extra?: RegExp;
  /** Prepares the document. */
  readonly setup?: (document: unknown) => void;
};

/** The fields to probe; for a field of a package entry, one anchor per kind that holds it. */
function probedFields(manifest: unknown): readonly ProbedField[] {
  const entries = objectEntries(get(manifest, ['packages']));
  const perKind = (test: (entry: unknown) => boolean): readonly (readonly [string, string])[] => {
    const seen = new Map<string, string>();
    for (const [key, entry] of entries) {
      const kind = String(get(entry, ['kind']));
      if (test(entry) && !seen.has(kind)) seen.set(kind, key);
    }
    return [...seen.entries()];
  };
  const vendoredWith = (test: (element: unknown) => boolean): readonly (readonly [string, string])[] =>
    perKind(
      (entry: unknown) =>
        typeof get(entry, ['vendored', 0, 'source']) === 'string' && test(get(entry, ['vendored', 0])),
    );
  const pinned =
    (path: Path) =>
    (document: unknown): void => {
      const element = get(document, path) as Record<string, unknown>;
      element['source'] = {
        repository: 'https://github.com/a/b',
        tag: 't',
        commit: '0'.repeat(40),
        from: 'a',
        exclude: ['b'],
      };
      element['deployed'] = {
        repository: 'https://github.com/a/b',
        tag: 't',
        commit: '0'.repeat(40),
        from: 'a',
        folders: ['b'],
      };
      element['deployedFromOlder'] = [{ tag: 't', commit: '0'.repeat(40), files: ['a'] }];
    };
  const family = Object.keys(asObject(get(manifest, ['generations'])))[0];
  const product = Object.keys(asObject(get(manifest, ['docs', 'products'])))[0];
  const template = entries.find(([key]) => key !== '.')?.[0];
  const has =
    (path: Path) =>
    (entry: unknown): boolean =>
      get(entry, path) !== undefined;
  const nonEmpty =
    (path: Path) =>
    (entry: unknown): boolean => {
      const list = get(entry, path);
      return Array.isArray(list) && list.length > 0;
    };

  return [
    {
      field: 'packages keys',
      kind: '',
      form: 'packageKey',
      path: ['packages'],
      key: true,
      value: (document: unknown) => structuredClone(get(document, ['packages', template ?? ''])),
    },
    {
      field: 'generations keys',
      kind: '',
      form: 'unprefixedRelativePath',
      path: ['generations'],
      key: true,
      value: (document: unknown) => structuredClone(get(document, ['generations', family ?? ''])),
    },
    { field: 'generations.*.current', kind: '', form: 'packageKey', path: ['generations', family, 'current'] },
    {
      field: 'generations.*.previous.path',
      kind: '',
      form: 'packageKey',
      path: ['generations', family, 'previous', 'path'],
    },
    {
      field: 'generations.*.previous.origin.differs[]',
      kind: '',
      form: 'unprefixedRelativePath',
      path: ['generations', family, 'previous', 'origin', 'differs', 0],
    },
    {
      field: 'docs.products keys',
      kind: '',
      form: 'packageKey',
      path: ['docs', 'products'],
      key: true,
      value: (document: unknown) => structuredClone(get(document, ['docs', 'products', product ?? ''])),
    },
    {
      field: 'docs.products.*.generator',
      kind: '',
      form: 'prefixedRelativePath',
      path: ['docs', 'products', product, 'generator'],
      wrap: (probe: string) => `${probe}/x.mjs`,
      extra: /\.mjs$/,
    },
    { field: 'inventory.exclude[]', kind: '', form: 'prefixedRelativePath', path: ['inventory', 'exclude', 0] },
    { field: 'tarballs.relPath', kind: '', form: 'prefixedRelativePath', path: ['tarballs', 'relPath'] },
    ...perKind(has(['memberOf'])).map(([kind, key]): ProbedField => ({
      field: 'memberOf',
      kind,
      form: 'prefixedRelativePath',
      path: ['packages', key, 'memberOf'],
    })),
    ...perKind(has(['dependencyGroup'])).map(([kind, key]): ProbedField => ({
      field: 'dependencyGroup',
      kind,
      form: 'unprefixedRelativePath',
      path: ['packages', key, 'dependencyGroup'],
    })),
    ...perKind(has(['publishedRelPath'])).map(([kind, key]): ProbedField => ({
      field: 'publishedRelPath',
      kind,
      form: 'prefixedRelativePath',
      path: ['packages', key, 'publishedRelPath'],
      ...(kind === 'dev' ? { wrap: (probe: string) => `${probe}/pkg`, extra: /\/pkg$/ } : {}),
    })),
    ...perKind(nonEmpty(['consumerTests', 'cjs'])).map(([kind, key]): ProbedField => ({
      field: 'consumerTests.cjs[]',
      kind,
      form: 'prefixedRelativePath',
      path: ['packages', key, 'consumerTests', 'cjs', 0],
    })),
    ...perKind(nonEmpty(['consumerTests', 'esm'])).map(([kind, key]): ProbedField => ({
      field: 'consumerTests.esm[]',
      kind,
      form: 'prefixedRelativePath',
      path: ['packages', key, 'consumerTests', 'esm', 0],
    })),
    ...perKind(nonEmpty(['generated'])).map(([kind, key]): ProbedField => ({
      field: 'generated[].relPath',
      kind,
      form: 'prefixedRelativePath',
      path: ['packages', key, 'generated', 0, 'relPath'],
    })),
    ...vendoredWith(() => true).flatMap(([kind, key]): readonly ProbedField[] => {
      const v: Path = ['packages', key, 'vendored', 0];
      const setup = pinned(v);
      return [
        { field: 'vendored[].relPath', kind, form: 'prefixedRelativePath', path: [...v, 'relPath'] },
        { field: 'vendored[].source when a string', kind, form: 'prefixedRelativePath', path: [...v, 'source'] },
        {
          field: 'vendored[].source.from',
          kind,
          form: 'unprefixedRelativePath',
          path: [...v, 'source', 'from'],
          setup,
        },
        {
          field: 'vendored[].source.exclude[]',
          kind,
          form: 'unprefixedRelativePath',
          path: [...v, 'source', 'exclude', 0],
          setup,
        },
        {
          field: 'vendored[].deployed.from',
          kind,
          form: 'unprefixedRelativePath',
          path: [...v, 'deployed', 'from'],
          setup,
        },
        {
          field: 'vendored[].deployed.folders[]',
          kind,
          form: 'filename',
          path: [...v, 'deployed', 'folders', 0],
          setup,
        },
        {
          field: 'vendored[].deployedFromOlder[].files[]',
          kind,
          form: 'unprefixedRelativePath',
          path: [...v, 'deployedFromOlder', 0, 'files', 0],
          setup,
        },
      ];
    }),
    ...vendoredWith(nonEmpty(['files'])).flatMap(([kind, key]): readonly ProbedField[] => {
      const v: Path = ['packages', key, 'vendored', 0];
      const listed = String(get(manifest, [...v, 'files', 0]));
      const emptyRenamed = (document: unknown): void => {
        (get(document, v) as Record<string, unknown>)['renamed'] = {};
      };
      return [
        { field: 'vendored[].files[]', kind, form: 'filename', path: [...v, 'files', 0] },
        {
          field: 'vendored[].renamed keys',
          kind,
          form: 'filename',
          path: [...v, 'renamed'],
          key: true,
          value: () => 'a',
          setup: emptyRenamed,
        },
        {
          field: 'vendored[].renamed values',
          kind,
          form: 'filename',
          path: [...v, 'renamed', listed],
          setup: emptyRenamed,
        },
      ];
    }),
    ...vendoredWith(nonEmpty(['rewrites'])).map(([kind, key]): ProbedField => ({
      field: 'vendored[].rewrites[].file',
      kind,
      form: 'filename',
      path: ['packages', key, 'vendored', 0, 'rewrites', 0, 'file'],
    })),
  ];
}

/** Probes each field; returns the fields probed. */
function probeFields(context: Context, fields: readonly ProbedField[]): ReadonlySet<string> {
  const probed = new Set<string>();
  for (const field of fields) {
    if (field.path.includes(undefined)) continue;
    const path = field.path as Path;
    const parent = field.key ? path : path.slice(0, -1);
    if (!field.setup && get(context.manifest, parent) === undefined) continue;
    probed.add(field.field);

    const wrong: Record<'TOPOR-02.2' | 'TOPOR-02.3', string[]> = { 'TOPOR-02.2': [], 'TOPOR-02.3': [] };
    // A field with a further pattern gets each probe twice: as is, and made to meet that further pattern.
    const values = PROBES.flatMap((probe) => (field.wrap ? [probe, field.wrap(probe)] : [probe]));
    for (const value of values) {
      const expected = FORM[field.form].test(value) && (field.extra ? field.extra.test(value) : true);
      const document = structuredClone(context.manifest);
      field.setup?.(document);
      if (field.key) (get(document, path) as Record<string, unknown>)[value] = field.value?.(document);
      else put(document, path, value);

      const verdict = judge(context, document, path, field.key ? value : undefined);
      if (verdict.schemaRejects === expected)
        wrong['TOPOR-02.2'].push(`${expected ? 'rejects' : 'accepts'} '${value}'`);
      if (!expected && !verdict.loaderRejects) wrong['TOPOR-02.3'].push(`accepts '${value}'`);
      if (expected && verdict.loaderFormRejects) {
        wrong['TOPOR-02.3'].push(`rejects '${value}' ("${verdict.loaderMessage}")`);
      }
    }
    for (const [id, list] of Object.entries(wrong)) {
      if (list.length === 0) continue;
      context.findings.push({
        id,
        where: `${field.field}${field.kind ? ` [${field.kind}]` : ''} (${field.form})`,
        message: [...new Set(list)].join(', '),
      });
    }
  }
  return probed;
}

type Verdict = {
  readonly schemaRejects: boolean;
  readonly loaderRejects: boolean;
  readonly loaderFormRejects: boolean;
  readonly loaderMessage: string | undefined;
};

/**
 * Verdicts on one probe: does the schema reject it at the field? does the loader reject it at the field, and is one
 * of those rejections about the form (not a rule between fields)?
 */
function judge(context: Context, document: unknown, path: Path, key: string | undefined): Verdict {
  context.validate(document);
  const schemaRejects = (context.validate.errors ?? []).some(
    (error: ErrorObject) =>
      error.instancePath === ajvPath(path) &&
      (key === undefined || error.params['propertyName'] === key || error.params['additionalProperty'] === key),
  );
  const text = rejection(context.parse, document) ?? '';
  const at = `→ at ${zodPath(key === undefined ? path : [...path, key])}`;
  const blocks = text.split('✖').filter((block) => block.split('\n').some((line) => line.trim() === at));
  const formBlock = blocks.find((block) => !BETWEEN_FIELDS.some((message) => message.test(block)));
  return {
    schemaRejects,
    loaderRejects: blocks.length > 0,
    loaderFormRejects: formBlock !== undefined,
    loaderMessage: formBlock?.trim().split('\n')[0]?.trim(),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// TOPOR-02.4: every value of the manifest itself matches its field's pattern (and its further pattern).

type ManifestValue = {
  readonly field: string;
  readonly path: Path;
  readonly value: string;
  readonly extra: RegExp | undefined;
  /** The value is a key. */
  readonly key: boolean;
};

function manifestValues(manifest: unknown): readonly ManifestValue[] {
  const values: ManifestValue[] = [];
  const add = (field: string, path: Path, value: unknown, extra?: RegExp, key = false): void => {
    if (typeof value === 'string') values.push({ field, path, value, extra, key });
  };

  for (const [key] of objectEntries(get(manifest, ['packages'])))
    add('packages keys', ['packages', key], key, undefined, true);
  for (const [family, pair] of objectEntries(get(manifest, ['generations']))) {
    add('generations keys', ['generations', family], family, undefined, true);
    add('generations.*.current', ['generations', family, 'current'], get(pair, ['current']));
    add('generations.*.previous.path', ['generations', family, 'previous', 'path'], get(pair, ['previous', 'path']));
    arrayOf(get(pair, ['previous', 'origin', 'differs'])).forEach((value: unknown, index: number) =>
      add(
        'generations.*.previous.origin.differs[]',
        ['generations', family, 'previous', 'origin', 'differs', index],
        value,
      ),
    );
  }
  for (const [productKey, product] of objectEntries(get(manifest, ['docs', 'products']))) {
    add('docs.products keys', ['docs', 'products', productKey], productKey, undefined, true);
    add(
      'docs.products.*.generator',
      ['docs', 'products', productKey, 'generator'],
      get(product, ['generator']),
      /\.mjs$/,
    );
  }
  arrayOf(get(manifest, ['inventory', 'exclude'])).forEach((value: unknown, index: number) =>
    add('inventory.exclude[]', ['inventory', 'exclude', index], value),
  );
  add('tarballs.relPath', ['tarballs', 'relPath'], get(manifest, ['tarballs', 'relPath']));

  for (const [key, entry] of objectEntries(get(manifest, ['packages']))) {
    const at: Path = ['packages', key];
    add('memberOf', [...at, 'memberOf'], get(entry, ['memberOf']));
    add('dependencyGroup', [...at, 'dependencyGroup'], get(entry, ['dependencyGroup']));
    add(
      'publishedRelPath',
      [...at, 'publishedRelPath'],
      get(entry, ['publishedRelPath']),
      get(entry, ['kind']) === 'dev' ? /\/pkg$/ : undefined,
    );
    for (const moduleKind of ['cjs', 'esm']) {
      arrayOf(get(entry, ['consumerTests', moduleKind])).forEach((value: unknown, index: number) =>
        add(`consumerTests.${moduleKind}[]`, [...at, 'consumerTests', moduleKind, index], value),
      );
    }
    arrayOf(get(entry, ['vendored'])).forEach((element: unknown, index: number) =>
      addVendoredValues({ add, at: [...at, 'vendored', index], element }),
    );
    arrayOf(get(entry, ['generated'])).forEach((element: unknown, index: number) =>
      add('generated[].relPath', [...at, 'generated', index, 'relPath'], get(element, ['relPath'])),
    );
  }
  return values;
}

type VendoredValuesInput = {
  readonly add: (field: string, path: Path, value: unknown, extra?: RegExp, key?: boolean) => void;
  readonly at: Path;
  readonly element: unknown;
};

function addVendoredValues({ add, at, element }: VendoredValuesInput): void {
  add('vendored[].relPath', [...at, 'relPath'], get(element, ['relPath']));
  const source = get(element, ['source']);
  if (typeof source === 'string') {
    add('vendored[].source when a string', [...at, 'source'], source);
  } else {
    add('vendored[].source.from', [...at, 'source', 'from'], get(source, ['from']));
    arrayOf(get(source, ['exclude'])).forEach((value: unknown, index: number) =>
      add('vendored[].source.exclude[]', [...at, 'source', 'exclude', index], value),
    );
  }
  add('vendored[].deployed.from', [...at, 'deployed', 'from'], get(element, ['deployed', 'from']));
  arrayOf(get(element, ['deployed', 'folders'])).forEach((value: unknown, index: number) =>
    add('vendored[].deployed.folders[]', [...at, 'deployed', 'folders', index], value),
  );
  arrayOf(get(element, ['deployedFromOlder'])).forEach((older: unknown, olderIndex: number) =>
    arrayOf(get(older, ['files'])).forEach((value: unknown, index: number) =>
      add('vendored[].deployedFromOlder[].files[]', [...at, 'deployedFromOlder', olderIndex, 'files', index], value),
    ),
  );
  arrayOf(get(element, ['files'])).forEach((value: unknown, index: number) =>
    add('vendored[].files[]', [...at, 'files', index], value),
  );
  for (const [from, to] of objectEntries(get(element, ['renamed']))) {
    add('vendored[].renamed keys', [...at, 'renamed', from], from, undefined, true);
    add('vendored[].renamed values', [...at, 'renamed', from], to);
  }
  arrayOf(get(element, ['rewrites'])).forEach((rewrite: unknown, index: number) =>
    add('vendored[].rewrites[].file', [...at, 'rewrites', index, 'file'], get(rewrite, ['file'])),
  );
}

function matches(value: ManifestValue): boolean {
  const form = FIELD_FORM[value.field];
  return form !== undefined && FORM[form].test(value.value) && (!value.extra || value.extra.test(value.value));
}

// ---------------------------------------------------------------------------------------------------------------
// The manifest as written, against the schema (TOPOR-02.1) and, when it does not load, against the loader.

type SchemaError = ErrorObject & { readonly path: Path };

type LoaderBlock = {
  readonly message: string;
  readonly path: Path;
};

type AsWrittenInput = {
  readonly context: Context;
  readonly values: readonly ManifestValue[];
  readonly bad: readonly ManifestValue[];
  readonly loadError: string | undefined;
};

function manifestAsWritten(input: AsWrittenInput): void {
  const { context, values, bad, loadError } = input;
  const manifest = context.manifest;
  const onBad = (path: Path): boolean => bad.some((value) => under(path, value.path));
  const blocks = loaderBlocks(loadError);

  // TOPOR-02.1 without the loader: the schema's errors, less those a value of a TOPOR-02.4 line causes (at it, or
  // around it through a combinator), and less a combinator's summary when a plainer error sits at or below it.
  context.validate(manifest);
  const raw: readonly SchemaError[] = (context.validate.errors ?? []).map((error: ErrorObject) => ({
    ...error,
    path: pointerPath(manifest, error.instancePath),
  }));
  const errors = raw.filter(
    (error) =>
      !onBad(error.path) &&
      !(combined(error) && bad.some((value) => under(value.path, error.path))) &&
      !bad.some((value) => value.key && same(value.path, [...error.path, String(namedIn(error))])),
  );
  const kept = keptErrors(errors, raw, bad);

  const schemaLines = new Map<string, PathFormsFinding>();
  const addLine = (finding: PathFormsFinding): void => {
    schemaLines.set(`${finding.id} ${finding.where}: ${finding.message}`, finding);
  };
  // A schema error on a path-field value that its pattern accepts is the schema's fault (TOPOR-02.2), not the
  // manifest's.
  const accepted = (error: SchemaError): ManifestValue | undefined => {
    const name = namedIn(error);
    const hit =
      name !== undefined
        ? values.find((value) => value.key && value.value === name && same(value.path, [...error.path, name]))
        : values.find((value) => !value.key && same(value.path, error.path));
    return hit && matches(hit) ? hit : undefined;
  };
  // A value of the wrong type is the one finding at its path: the other errors there follow from it.
  const typed = kept.filter((error) => error.keyword === 'type');
  const schemaFaults = new Set<string>();
  for (const error of kept) {
    const hit =
      error.keyword === 'pattern' || error.keyword === 'additionalProperties' || error.propertyName !== undefined
        ? accepted(error)
        : undefined;
    if (hit) {
      addLine({
        id: 'TOPOR-02.2',
        where: zodPath(hit.path),
        message: `the schema rejects '${hit.value}', which its pattern accepts (${error.message ?? ''})`,
      });
      schemaFaults.add(zodPath(hit.path));
      continue;
    }
    if (error.keyword !== 'type' && typed.some((other) => same(other.path, error.path))) continue;
    // Type errors of several branches at one path are one finding: "must be string or object".
    if (error.keyword === 'type' && typed.find((other) => same(other.path, error.path)) !== error) continue;

    const message =
      error.keyword === 'type'
        ? `must be ${typed
            .filter((other) => same(other.path, error.path))
            .map((other) => String(other.params['type']))
            .join(' or ')}`
        : (error.message ?? '');
    const named = error.params['additionalProperty'] ?? error.params['propertyName'] ?? error.propertyName;
    // The shape of a family (exactly current and previous) belongs to NR-87. Whether an entry is a member follows from
    // its kind: TOPOR-03.3. The vendoredElement blocks whose `$comment` cites VENDR-01.1 state that sub-rule.
    const id = isVendoredDeclarationError(error)
      ? 'VENDR-01.1'
      : error.path.length === 2 && error.path[0] === 'generations' && error.keyword !== 'pattern'
        ? 'NR-87'
        : error.path.length === 3 &&
            error.path[0] === 'packages' &&
            error.path[2] === 'member' &&
            error.keyword === 'const'
          ? 'TOPOR-03.3'
          : 'TOPOR-02.1';
    // A combinator says only that the entry fails; the loader's message on it says why.
    const why = COMBINATORS.has(error.keyword)
      ? blocks.find((block) => under(block.path, error.path))?.message
      : undefined;
    addLine({
      id,
      where: zodPath(error.path) || '(root)',
      message: `${message}${named !== undefined ? ` '${String(named)}'` : ''}${why ? ` (loader: "${why}")` : ''}`,
    });
  }
  // The loader and the schema accept a missing `$schema`; `check json-schemas` requires it, but does not run here.
  if (get(manifest, ['$schema']) === undefined) addLine({ id: 'TOPOR-02.1', where: '$schema', message: 'missing' });
  context.findings.push(...schemaLines.values());

  loaderRejections({ context, values, bad, blocks, errors, kept, schemaFaults });
}

/** `errors` less a combinator's summary when a plainer error sits at or below it, and less unmeant branch types. */
function keptErrors(
  errors: readonly SchemaError[],
  raw: readonly SchemaError[],
  bad: readonly ManifestValue[],
): readonly SchemaError[] {
  const plain = errors.filter((error) => !COMBINATORS.has(error.keyword));
  const kept = errors
    .filter((error) => !COMBINATORS.has(error.keyword) || !plain.some((other) => under(other.path, error.path)))
    .filter(
      (error, index, all) =>
        !COMBINATORS.has(error.keyword) ||
        all.findIndex((other) => COMBINATORS.has(other.keyword) && same(other.path, error.path)) === index,
    );
  // A type error beside a failed oneOf/anyOf at the same path comes from a branch the value never meant to take.
  const branchType = (error: SchemaError): boolean =>
    error.keyword === 'type' &&
    raw.some((other) => (other.keyword === 'oneOf' || other.keyword === 'anyOf') && same(other.path, error.path));
  for (let index = kept.length - 1; index >= 0; index--) {
    const error = kept[index];
    if (error === undefined || !branchType(error)) continue;
    const plainer = kept.some(
      (other) =>
        other !== error && !COMBINATORS.has(other.keyword) && !branchType(other) && under(other.path, error.path),
    );
    if (plainer || bad.some((value) => under(value.path, error.path))) kept.splice(index, 1);
  }
  return kept;
}

type LoaderRejectionsInput = {
  readonly context: Context;
  readonly values: readonly ManifestValue[];
  readonly bad: readonly ManifestValue[];
  readonly blocks: readonly LoaderBlock[];
  readonly errors: readonly SchemaError[];
  readonly kept: readonly SchemaError[];
  readonly schemaFaults: ReadonlySet<string>;
};

/**
 * The loader's own rejections: a rule between fields goes to its owner; a value its pattern accepts is TOPOR-02.3; a
 * rejection the schema does not make is TOPOR-02.5. One line per path: a schema line, or else the loader's first
 * message on it. A path whose schema line is a TOPOR-02.2 fault stays open: the loader may be at fault too.
 */
function loaderRejections(input: LoaderRejectionsInput): void {
  const { context, values, bad, blocks, errors, kept, schemaFaults } = input;
  const seen = new Set(kept.map((error) => zodPath(error.path)).filter((path) => !schemaFaults.has(path)));
  const loaderPaths: Path[] = [];

  for (const { message, path } of blocks) {
    const value = get(context.manifest, path);
    const owner = OWNERS.find(([pattern]) => pattern.test(message));
    if (
      bad.some((other) => under(path, other.path)) ||
      bad.some((other) => under(other.path, path)) ||
      seen.has(zodPath(path)) ||
      loaderPaths.some((other) => under(path, other))
    ) {
      continue;
    }
    seen.add(zodPath(path));
    loaderPaths.push(path);
    if (owner) {
      context.findings.push({ id: owner[1](value, context.manifest), where: zodPath(path), message });
      continue;
    }
    const schemaRejectsToo = errors.some(
      (error) =>
        !schemaFaults.has(zodPath(error.path)) && (under(error.path, path) || same(error.path, path.slice(0, -1))),
    );
    if (schemaRejectsToo) continue;

    const onKey = /Invalid key in record/.test(message);
    const field = values.find((other) => other.key === onKey && same(other.path, path));
    if (field && context.formMessages.has(message) && matches(field)) {
      context.findings.push({
        id: 'TOPOR-02.3',
        where: zodPath(path),
        message: `the loader rejects '${field.value}', which its pattern accepts ("${message}")`,
      });
      continue;
    }
    context.findings.push({
      id: 'TOPOR-02.5',
      where: zodPath(path) || '(root)',
      message: `the loader rejects what the schema accepts, fix the manifest and the schema ("${message}")`,
    });
  }
}

/** The blocks of a loader rejection: the first line of each, and the path its `→ at` line names. */
function loaderBlocks(loadError: string | undefined): readonly LoaderBlock[] {
  return (loadError ?? '')
    .split('✖')
    .slice(1)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const at = lines.find((line) => line.startsWith('→ at ')) ?? '→ at ';
      return { message: lines[0] ?? '', path: parseZodPath(at.slice('→ at '.length)) };
    });
}

function parseZodPath(text: string): Path {
  const path: Key[] = [];
  const token = /^(?:\.?([A-Za-z_$][\w$]*)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]|\.)/;
  let rest = text;
  for (let match = token.exec(rest); rest && match; match = token.exec(rest)) {
    path.push(
      match[1] ??
        (match[2] !== undefined ? Number(match[2]) : match[3] !== undefined ? (JSON.parse(match[3]) as string) : ''),
    );
    rest = rest.slice(match[0].length);
  }
  return path;
}

function combined(error: SchemaError): boolean {
  return (
    COMBINATORS.has(error.keyword) ||
    error.propertyName !== undefined ||
    /\/(?:oneOf|anyOf|allOf|then|else|not|propertyNames)\//.test(error.schemaPath)
  );
}

/** The key an error names: an additional property, or a property name. */
function namedIn(error: SchemaError): string | undefined {
  const name = error.params['additionalProperty'] ?? error.propertyName ?? error.params['propertyName'];
  return name === undefined ? undefined : String(name);
}

/** The path of an ajv instance pointer, with a number for an index into an array of `document`. */
function pointerPath(document: unknown, instancePath: string): Path {
  const keys = instancePath
    .split('/')
    .slice(1)
    .map((key) => key.replace(/~1/g, '/').replace(/~0/g, '~'));
  return keys.map((key, index) => (Array.isArray(get(document, keys.slice(0, index))) ? Number(key) : key));
}

// ---------------------------------------------------------------------------------------------------------------
// JSON helpers.

function rejection(parse: (document: unknown) => void, document: unknown): string | undefined {
  try {
    parse(document);
    return undefined;
  } catch (error) {
    return messageOf(error);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asObject(value: unknown): Record<string, unknown> {
  return isObject(value) ? value : {};
}

function objectEntries(value: unknown): readonly (readonly [string, unknown])[] {
  return isObject(value) ? Object.entries(value) : [];
}

function arrayOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function get(node: unknown, path: Path): unknown {
  let current: unknown = node;
  for (const key of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<Key, unknown>)[key];
  }
  return current;
}

function put(node: unknown, path: Path, value: unknown): void {
  const parent = get(node, path.slice(0, -1)) as Record<Key, unknown>;
  const last = path.at(-1);
  if (last !== undefined) parent[last] = value;
}

function same(left: Path, right: Path): boolean {
  return left.length === right.length && left.every((key, index) => String(key) === String(right[index]));
}

function under(path: Path, prefix: Path): boolean {
  return prefix.length <= path.length && same(path.slice(0, prefix.length), prefix);
}

/** A path as zod prints it: `packages["./common"].memberOf`. */
function zodPath(path: Path): string {
  return path
    .map((key, index) =>
      typeof key === 'number'
        ? `[${key}]`
        : key === ''
          ? '.'
          : /^[A-Za-z_$][\w$]*$/.test(key)
            ? `${index ? '.' : ''}${key}`
            : `[${JSON.stringify(key)}]`,
    )
    .join('');
}

/** A path as an ajv instance pointer: `/packages/.~1common/memberOf`. */
function ajvPath(path: Path): string {
  return path.map((key) => `/${String(key).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');
}
