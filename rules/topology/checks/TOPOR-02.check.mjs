#!/usr/bin/env node
// Check of TOPOR-02.1 to TOPOR-02.6 (rules/topology/rules/entries/TOPOR-02.md). Usage:
//   node --experimental-strip-types --no-warnings rules/topology/checks/TOPOR-02.check.mjs <workspace root> [<validator repository>]
// The manifest and its schema come from the workspace root, the loader and ajv from the validator repository
// (default: the current folder). Every line printed is one finding and starts with the rule ID that owns it.
// The schema alone: every string field is a path field with a $ref to a path pattern, or listed as not a path
// (TOPOR-02.2). When the manifest loads: each path field gets probe values, the schema (ajv) and the loader (parseNpmManifest)
// judge them, and each verdict is compared with the field's pattern (TOPOR-02.2, TOPOR-02.3); a field of a package entry
// is probed on one entry of each kind that holds it; every manifest value is checked against its pattern (TOPOR-02.4).
// Exit 0: all hold. Exit 1: findings. Exit 2: the files or tools cannot be loaded, or a field has no instance to probe.
// When the manifest does not load: the manifest as written is judged without probes (TOPOR-02.4, the schema's errors,
// then the first loader rejection on each value under its owner, TOPOR-02.3, TOPOR-02.5 or TOPOR-02.6), and it exits 2.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(process.argv[2] ?? '.');
const validator = resolve(process.argv[3] ?? '.');
// Any crash means "not decided", never a finding.
process.on('uncaughtException', (error) => {
  console.error(`not decided: ${error.message}`);
  process.exit(2);
});
let manifest, schema, Ajv, parseNpmManifest, loaderSource;
try {
  const text = readFileSync(join(root, 'npm-manifest.json'), 'utf8');
  try {
    manifest = JSON.parse(text);
    if (manifest === null || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('not an object');
  } catch (error) {
    console.log(`TOPOR-02.1 npm-manifest.json: not a JSON object (${error.message})`);
    console.error('the manifest is not a JSON object, so TOPOR-02.2 to TOPOR-02.6 are not decided');
    process.exit(2);
  }
  loaderSource = readFileSync(join(validator, 'fhevm-npm/manifest.ts'), 'utf8');
  schema = JSON.parse(readFileSync(join(root, 'fhevm-npm/schemas/npm-manifest.schema.json'), 'utf8'));
  Ajv = createRequire(join(validator, 'fhevm-npm/package.json'))('ajv/dist/2020.js').Ajv2020;
  ({ parseNpmManifest } = await import(pathToFileURL(join(validator, 'fhevm-npm/manifest.ts')).href));
} catch (error) {
  console.error(
    `cannot load the manifest or the schema under ${root}, or ajv or the loader under ${validator}: ${error.message}`,
  );
  process.exit(2);
}

// The four path patterns of TOPOR-02.
const S = '(?!\\.{1,2}(?:/|$))[A-Za-z0-9._-]+';
const FORM = {
  packageKey: new RegExp(`^\\.(?:/${S})*$`),
  prefixedRelativePath: new RegExp(`^\\.(?:/${S})+$`),
  unprefixedRelativePath: new RegExp(`^${S}(?:/${S})*$`),
  filename: /^(?!\.{1,2}$)[A-Za-z0-9._-]+$/,
};
const PROBES = [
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
// The loader's rules between fields, each with the rule that owns it: a rejection with one of these messages is not
// about the form of the value. Any other rejection of a value that the pattern accepts is a finding of TOPOR-02.3.
// An owner may depend on the manifest: a memberOf naming a key of another kind is TOPOR-03.5, one naming no key TOPOR-01.4.
const OWNERS = [
  [/is not a manifest package/, () => 'TOPOR-01.4'],
  [
    /is not a workspace-root entry/,
    (value) => (manifest.packages?.[value] === undefined ? 'TOPOR-01.4' : 'TOPOR-03.5'),
  ],
  [/a member must live inside its installation root/, () => 'TOPOR-03.5'],
  [
    /must be a workspace member|cannot be a workspace member|is an installation root, never a member/,
    () => 'TOPOR-03.3',
  ],
  [/is not a dev package|does not live under|the previous generation must differ/, () => 'NR-87'],
  [/does not support (?:ESM|CJS)/, () => 'NR-54'],
  [/must name a file listed in `files`/, () => 'NR-42b'],
  // Checks of one entry that JSON Schema cannot state: TOPOR-02.6.
  [
    /is listed in two elements of deployedFromOlder|two destination files name the same source file|renames a file to its own name|a package cannot consume itself|cannot be both required and excluded|is not listed in dependencies\.forbidden/,
    () => 'TOPOR-02.6',
  ],
];
// The loader's messages about the form of a value: the message of each `.regex(…, '…')` in its source, and zod's
// message on a key. Only these can make a finding of TOPOR-02.3.
const FORM_MESSAGES = new Set([
  'Invalid key in record',
  ...[
    ...loaderSource.matchAll(
      /\.regex\(\s*(?:\/(?:\\.|\[(?:\\.|[^\]\n])*\]|[^/\n[])+\/[a-z]*|[A-Z_]+)\s*,\s*'([^']+)'/g,
    ),
  ].map((m) => m[1]),
]);
const BETWEEN_FIELDS = OWNERS.map(([message]) => message);

// The options of `check json-schemas`, so that both accept the same schemas.
let validate;
try {
  validate = new Ajv({ allErrors: true, strict: true, strictRequired: false, strictTypes: false }).compile(schema);
} catch (error) {
  console.log(`TOPOR-02.1 fhevm-npm/schemas/npm-manifest.schema.json: not a valid JSON Schema (${error.message})`);
  console.error('the schema does not compile, so TOPOR-02.2 to TOPOR-02.6 are not decided');
  process.exit(2);
}
const get = (node, path) => path.reduce((n, k) => n?.[k], node);
const put = (node, path, value) => {
  get(node, path.slice(0, -1))[path.at(-1)] = value;
};
const zodPath = (path) =>
  path
    .map((k, i) =>
      typeof k === 'number'
        ? `[${k}]`
        : k === ''
          ? '.'
          : /^[A-Za-z_$][\w$]*$/.test(k)
            ? `${i ? '.' : ''}${k}`
            : `[${JSON.stringify(k)}]`,
    )
    .join('');
const ajvPath = (path) => path.map((k) => `/${String(k).replace(/~/g, '~0').replace(/\//g, '~1')}`).join('');

// Verdicts on one probe: does the schema reject it at the field? does the loader reject it at the field, and is one
// of those rejections about the form (not a rule between fields)?
function judge(document, path, key) {
  validate(document);
  const schemaRejects = (validate.errors ?? []).some(
    (e) =>
      e.instancePath === ajvPath(path) &&
      (key === undefined || e.params?.propertyName === key || e.params?.additionalProperty === key),
  );
  let text = '';
  try {
    parseNpmManifest(document);
  } catch (error) {
    text = String(error.message);
  }
  const at = `→ at ${zodPath(key === undefined ? path : [...path, key])}`;
  const blocks = text.split('✖').filter((block) => block.split('\n').some((line) => line.trim() === at));
  const form = (block) => !BETWEEN_FIELDS.some((message) => message.test(block));
  const formBlock = blocks.find(form);
  return {
    schemaRejects,
    loaderRejects: blocks.length > 0,
    loaderFormRejects: formBlock !== undefined,
    loaderMessage: formBlock?.trim().split('\n')[0].trim(),
  };
}

// Anchors: for a field of a package entry, the first entry of each kind that holds it.
const entries = Object.entries(manifest.packages ?? {});
const perKind = (test) => {
  const seen = new Map();
  for (const [key, entry] of entries) if (test(entry) && !seen.has(entry.kind)) seen.set(entry.kind, key);
  return [...seen.entries()];
};
const vendoredWith = (test) => perKind((e) => typeof e.vendored?.[0]?.source === 'string' && test(e.vendored[0]));
const pinned = (path) => (m) => {
  const v = get(m, path);
  v.source = { repository: 'https://github.com/a/b', tag: 't', commit: '0'.repeat(40), from: 'a', exclude: ['b'] };
  v.deployed = { repository: 'https://github.com/a/b', tag: 't', commit: '0'.repeat(40), from: 'a', folders: ['b'] };
  v.deployedFromOlder = [{ tag: 't', commit: '0'.repeat(40), files: ['a'] }];
};
const family = Object.keys(manifest.generations ?? {})[0];
const product = Object.keys(manifest.docs?.products ?? {})[0];
const template = entries.find(([key]) => key !== '.')?.[0];

// [field, kind or '', form, path, options]: key: the probe is a key under path, with value(document) as its value;
// wrap: probe → value that meets the further pattern; extra: the further pattern; setup: prepares the document.
let loadError;
try {
  parseNpmManifest(manifest);
} catch (error) {
  loadError = String(error.message);
}
const fields = loadError
  ? []
  : [
      [
        'packages keys',
        '',
        'packageKey',
        ['packages'],
        { key: true, value: (m) => structuredClone(m.packages[template]) },
      ],
      [
        'generations keys',
        '',
        'unprefixedRelativePath',
        ['generations'],
        { key: true, value: (m) => structuredClone(m.generations[family]) },
      ],
      ['generations.*.current', '', 'packageKey', ['generations', family, 'current']],
      ['generations.*.previous', '', 'packageKey', ['generations', family, 'previous']],
      [
        'docs.products keys',
        '',
        'packageKey',
        ['docs', 'products'],
        { key: true, value: (m) => structuredClone(m.docs.products[product]) },
      ],
      [
        'docs.products.*.generator',
        '',
        'prefixedRelativePath',
        ['docs', 'products', product, 'generator'],
        { wrap: (p) => `${p}/x.mjs`, extra: /\.mjs$/ },
      ],
      ['inventory.exclude[]', '', 'prefixedRelativePath', ['inventory', 'exclude', 0]],
      ['tarballs.relPath', '', 'prefixedRelativePath', ['tarballs', 'relPath']],
      ...perKind((e) => e.memberOf !== undefined).map(([kind, k]) => [
        'memberOf',
        kind,
        'prefixedRelativePath',
        ['packages', k, 'memberOf'],
      ]),
      ...perKind((e) => e.dependencyGroup !== undefined).map(([kind, k]) => [
        'dependencyGroup',
        kind,
        'unprefixedRelativePath',
        ['packages', k, 'dependencyGroup'],
      ]),
      ...perKind((e) => e.publishedRelPath !== undefined).map(([kind, k]) => [
        'publishedRelPath',
        kind,
        'prefixedRelativePath',
        ['packages', k, 'publishedRelPath'],
        kind === 'dev' ? { wrap: (p) => `${p}/pkg`, extra: /\/pkg$/ } : {},
      ]),
      ...perKind((e) => e.consumerTests?.cjs?.length).map(([kind, k]) => [
        'consumerTests.cjs[]',
        kind,
        'prefixedRelativePath',
        ['packages', k, 'consumerTests', 'cjs', 0],
      ]),
      ...perKind((e) => e.consumerTests?.esm?.length).map(([kind, k]) => [
        'consumerTests.esm[]',
        kind,
        'prefixedRelativePath',
        ['packages', k, 'consumerTests', 'esm', 0],
      ]),
      ...vendoredWith(() => true).flatMap(([kind, k]) => {
        const v = ['packages', k, 'vendored', 0];
        return [
          ['vendored[].relPath', kind, 'prefixedRelativePath', [...v, 'relPath']],
          ['vendored[].source when a string', kind, 'prefixedRelativePath', [...v, 'source']],
          ['vendored[].source.from', kind, 'unprefixedRelativePath', [...v, 'source', 'from'], { setup: pinned(v) }],
          [
            'vendored[].source.exclude[]',
            kind,
            'unprefixedRelativePath',
            [...v, 'source', 'exclude', 0],
            { setup: pinned(v) },
          ],
          [
            'vendored[].deployed.from',
            kind,
            'unprefixedRelativePath',
            [...v, 'deployed', 'from'],
            { setup: pinned(v) },
          ],
          ['vendored[].deployed.folders[]', kind, 'filename', [...v, 'deployed', 'folders', 0], { setup: pinned(v) }],
          [
            'vendored[].deployedFromOlder[].files[]',
            kind,
            'unprefixedRelativePath',
            [...v, 'deployedFromOlder', 0, 'files', 0],
            { setup: pinned(v) },
          ],
        ];
      }),
      ...vendoredWith((v) => v.files?.length).flatMap(([kind, k]) => {
        const v = ['packages', k, 'vendored', 0];
        const listed = manifest.packages[k].vendored[0].files[0];
        return [
          ['vendored[].files[]', kind, 'filename', [...v, 'files', 0]],
          [
            'vendored[].renamed keys',
            kind,
            'filename',
            [...v, 'renamed'],
            {
              key: true,
              value: () => 'a',
              setup: (m) => {
                get(m, v).renamed = {};
              },
            },
          ],
          [
            'vendored[].renamed values',
            kind,
            'filename',
            [...v, 'renamed', listed],
            {
              setup: (m) => {
                get(m, v).renamed = {};
              },
            },
          ],
        ];
      }),
      ...vendoredWith((v) => v.rewrites?.length).map(([kind, k]) => [
        'vendored[].rewrites[].file',
        kind,
        'filename',
        ['packages', k, 'vendored', 0, 'rewrites', 0, 'file'],
      ]),
    ];
// Every path field that the probes know must be probed at least once.
const TABLE = [
  'packages keys',
  'generations keys',
  'generations.*.current',
  'generations.*.previous',
  'docs.products keys',
  'docs.products.*.generator',
  'inventory.exclude[]',
  'tarballs.relPath',
  'memberOf',
  'dependencyGroup',
  'publishedRelPath',
  'consumerTests.cjs[]',
  'consumerTests.esm[]',
  'vendored[].relPath',
  'vendored[].source when a string',
  'vendored[].source.from',
  'vendored[].source.exclude[]',
  'vendored[].deployed.from',
  'vendored[].deployed.folders[]',
  'vendored[].deployedFromOlder[].files[]',
  'vendored[].files[]',
  'vendored[].renamed keys',
  'vendored[].renamed values',
  'vendored[].rewrites[].file',
];

const findings = [];
const probed = new Set();

// TOPOR-02.2, coverage: every string field of the schema is a path field that takes its pattern by $ref to one of
// the four path $defs, or is listed below as not a path. A string field is a string node with no $ref, and the keys
// of a map (an object with additionalProperties or patternProperties) unless propertyNames gives them a $ref.
// enum and const strings are never paths. The pointers are those of the schema: a restructured schema fails here
// until the list follows it.
const PATH_DEFS = new Set(Object.keys(FORM).map((name) => `#/$defs/${name}`));
const NOT_PATHS = new Set([
  '#/properties/dependencies/properties/forbidden/items',
  '#/properties/dependencies/properties/pinned/additionalProperties',
  '#/properties/dependencies/properties/pinned (keys)',
  '#/properties/foundry/properties/version',
  '#/properties/envVarNames/items',
  '#/properties/toolEnvVarNames/items',
  '#/$defs/packageJsonFieldName',
  '#/$defs/mirror/properties/repository',
  '#/$defs/pinnedSource/properties/repository',
  '#/$defs/pinnedSource/properties/tag',
  '#/$defs/pinnedSource/properties/commit',
  '#/$defs/pinnedSource/properties/digest',
  '#/$defs/generatedElement/properties/by',
  '#/$defs/vendoredElement/properties/reason',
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
]);
// An `if` only tests a value, it defines no field.
const SKIPPED_KEYWORDS = new Set(['enum', 'const', 'examples', 'default', 'description', '$comment', 'if']);
const unusedNotPaths = new Set(NOT_PATHS);
const stringFields = (node, pointer) => {
  if (Array.isArray(node)) return node.forEach((item, index) => stringFields(item, `${pointer}/${index}`));
  if (node === null || typeof node !== 'object' || PATH_DEFS.has(pointer)) return;
  const types = [node.type].flat();
  const judge = (field, what) => {
    if (NOT_PATHS.has(field)) return unusedNotPaths.delete(field);
    findings.push(
      `TOPOR-02.2 ${field}: ${what}; give it a $ref to one of the four path $defs, or list it as not a path`,
    );
  };
  if (node.$ref === undefined && types.includes('string') && node.enum === undefined && node.const === undefined)
    judge(
      pointer,
      `a string field with ${node.pattern === undefined ? 'no pattern' : `a pattern of its own, '${node.pattern}'`}`,
    );
  const isMap =
    (node.additionalProperties !== undefined && node.additionalProperties !== false) || node.patternProperties;
  if (isMap && !PATH_DEFS.has(node.propertyNames?.$ref)) judge(`${pointer} (keys)`, 'keys with no $ref');
  for (const [keyword, child] of Object.entries(node))
    if (!SKIPPED_KEYWORDS.has(keyword)) stringFields(child, `${pointer}/${keyword}`);
};
stringFields(schema, '#');
for (const field of unusedNotPaths)
  findings.push(`TOPOR-02.2 ${field}: listed as not a path, but the schema has no such string field`);
// The probes are judged against the manifest as written: when it does not load, every probe would inherit its
// errors, so TOPOR-02.2 and TOPOR-02.3 are not decided and the schema is applied on its own (TOPOR-02.1) below.
for (const [field, kind, form, path, options = {}] of loadError ? [] : fields) {
  const parent = options.key ? path : path.slice(0, -1);
  if (path.includes(undefined) || (!options.setup && get(manifest, parent) === undefined)) continue;
  probed.add(field);
  const wrong = { 'TOPOR-02.2': [], 'TOPOR-02.3': [] };
  // A field with a further pattern gets each probe twice: as is, and made to meet that further pattern.
  const values = PROBES.flatMap((probe) => (options.wrap ? [probe, options.wrap(probe)] : [probe]));
  for (const value of values) {
    const expected = FORM[form].test(value) && (options.extra ? options.extra.test(value) : true);
    const document = structuredClone(manifest);
    options.setup?.(document);
    if (options.key) get(document, path)[value] = options.value(document);
    else put(document, path, value);
    const verdict = judge(document, path, options.key ? value : undefined);
    if (verdict.schemaRejects === expected) wrong['TOPOR-02.2'].push(`${expected ? 'rejects' : 'accepts'} '${value}'`);
    if (!expected && !verdict.loaderRejects) wrong['TOPOR-02.3'].push(`accepts '${value}'`);
    if (expected && verdict.loaderFormRejects)
      wrong['TOPOR-02.3'].push(`rejects '${value}' ("${verdict.loaderMessage}")`);
  }
  for (const [id, list] of Object.entries(wrong)) {
    if (list.length)
      findings.push(`${id} ${field}${kind ? ` [${kind}]` : ''} (${form}): ${[...new Set(list)].join(', ')}`);
  }
}
const FIELD_FORM = {
  'packages keys': 'packageKey',
  'generations keys': 'unprefixedRelativePath',
  'generations.*.current': 'packageKey',
  'generations.*.previous': 'packageKey',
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
};
for (const [field, , form] of fields)
  if (FIELD_FORM[field] !== form) throw new Error(`field table out of step: ${field}`);

// TOPOR-02.4: every value of the manifest itself matches its field's pattern (and its further pattern).
const values = []; // [field, path, value, further pattern, key]
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const list = (x) => (Array.isArray(x) ? x : []);
const map = (x) => (isObject(x) ? Object.entries(x) : []);
const add = (field, path, value, extra, key = false) => {
  if (typeof value === 'string') values.push([field, path, value, extra, key]);
};
for (const [key] of map(manifest.packages)) add('packages keys', ['packages', key], key, undefined, true);
for (const [family, pair] of map(manifest.generations)) {
  add('generations keys', ['generations', family], family, undefined, true);
  add('generations.*.current', ['generations', family, 'current'], pair?.current);
  add('generations.*.previous', ['generations', family, 'previous'], pair?.previous);
}
for (const [productKey, product] of map(manifest.docs?.products)) {
  add('docs.products keys', ['docs', 'products', productKey], productKey, undefined, true);
  add('docs.products.*.generator', ['docs', 'products', productKey, 'generator'], product?.generator, /\.mjs$/);
}
list(manifest.inventory?.exclude).forEach((v, i) => add('inventory.exclude[]', ['inventory', 'exclude', i], v));
add('tarballs.relPath', ['tarballs', 'relPath'], manifest.tarballs?.relPath);
for (const [key, e] of map(manifest.packages)) {
  const at = ['packages', key];
  add('memberOf', [...at, 'memberOf'], e?.memberOf);
  add('dependencyGroup', [...at, 'dependencyGroup'], e?.dependencyGroup);
  add('publishedRelPath', [...at, 'publishedRelPath'], e?.publishedRelPath, e?.kind === 'dev' ? /\/pkg$/ : undefined);
  for (const moduleKind of ['cjs', 'esm']) {
    list(e?.consumerTests?.[moduleKind]).forEach((v, i) =>
      add(`consumerTests.${moduleKind}[]`, [...at, 'consumerTests', moduleKind, i], v),
    );
  }
  list(e?.vendored).forEach((v, i) => {
    const w = [...at, 'vendored', i];
    add('vendored[].relPath', [...w, 'relPath'], v?.relPath);
    if (typeof v?.source === 'string') add('vendored[].source when a string', [...w, 'source'], v.source);
    else {
      add('vendored[].source.from', [...w, 'source', 'from'], v?.source?.from);
      list(v?.source?.exclude).forEach((x, j) => add('vendored[].source.exclude[]', [...w, 'source', 'exclude', j], x));
    }
    add('vendored[].deployed.from', [...w, 'deployed', 'from'], v?.deployed?.from);
    list(v?.deployed?.folders).forEach((x, j) =>
      add('vendored[].deployed.folders[]', [...w, 'deployed', 'folders', j], x),
    );
    list(v?.deployedFromOlder).forEach((o, j) =>
      list(o?.files).forEach((x, k) =>
        add('vendored[].deployedFromOlder[].files[]', [...w, 'deployedFromOlder', j, 'files', k], x),
      ),
    );
    list(v?.files).forEach((x, j) => add('vendored[].files[]', [...w, 'files', j], x));
    for (const [from, to] of map(v?.renamed)) {
      add('vendored[].renamed keys', [...w, 'renamed', from], from, undefined, true);
      add('vendored[].renamed values', [...w, 'renamed', from], to);
    }
    list(v?.rewrites).forEach((r, j) => add('vendored[].rewrites[].file', [...w, 'rewrites', j, 'file'], r?.file));
  });
}
const matches = (field, value, extra) => FORM[FIELD_FORM[field]].test(value) && (!extra || extra.test(value));
const bad = values
  .filter(([field, , value, extra]) => !matches(field, value, extra))
  .map(([field, path, value, extra, key]) => ({ field, path, value, extra, key }));
for (const { field, path, value, extra } of bad) {
  findings.push(`TOPOR-02.4 ${zodPath(path)} (${FIELD_FORM[field]}${extra ? ` and ${extra}` : ''}): '${value}'`);
}

// The manifest as written, against the schema (TOPOR-02.1) and, when it does not load, against the loader.
{
  const same = (a, b) => a.length === b.length && a.every((k, i) => String(k) === String(b[i]));
  const under = (path, prefix) => prefix.length <= path.length && same(path.slice(0, prefix.length), prefix);
  const onBad = (path) => bad.some((b) => under(path, b.path));
  const COMBINATORS = new Set(['if', 'then', 'else', 'oneOf', 'anyOf', 'allOf', 'not', 'propertyNames']);
  const combined = (e) =>
    COMBINATORS.has(e.keyword) ||
    e.propertyName !== undefined ||
    /\/(?:oneOf|anyOf|allOf|then|else|not|propertyNames)\//.test(e.schemaPath);

  const parse = (text) => {
    const path = [];
    const token = /^(?:\.?([A-Za-z_$][\w$]*)|\[(\d+)\]|\[("(?:[^"\\]|\\.)*")\]|\.)/;
    for (let rest = text, m; rest && (m = token.exec(rest)); rest = rest.slice(m[0].length)) {
      path.push(m[1] ?? (m[2] !== undefined ? Number(m[2]) : m[3] !== undefined ? JSON.parse(m[3]) : ''));
    }
    return path;
  };
  const blocks = (loadError ?? '')
    .split('✖')
    .slice(1)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      return { message: lines[0], path: parse((lines.find((line) => line.startsWith('→ at ')) ?? '→ at ').slice(5)) };
    });

  // TOPOR-02.1 without the loader: the schema's errors, less those a value of an TOPOR-02.4 line causes (at it, or around
  // it through a combinator), and less a combinator's summary when a plainer error sits at or below it.
  validate(manifest);
  const pointer = (instancePath) =>
    instancePath
      .split('/')
      .slice(1)
      .map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'))
      .map((k, i, all) => (Array.isArray(get(manifest, all.slice(0, i))) ? Number(k) : k));
  const raw = (validate.errors ?? []).map((e) => ({ ...e, path: pointer(e.instancePath) }));
  const errors = raw.filter(
    (e) =>
      !onBad(e.path) &&
      !(combined(e) && bad.some((b) => under(b.path, e.path))) &&
      !bad.some(
        (b) =>
          b.key && same(b.path, [...e.path, e.params?.additionalProperty ?? e.propertyName ?? e.params?.propertyName]),
      ),
  );
  const plain = errors.filter((e) => !COMBINATORS.has(e.keyword));
  const kept = errors
    .filter((e) => !COMBINATORS.has(e.keyword) || !plain.some((p) => under(p.path, e.path)))
    .filter(
      (e, i, all) =>
        !COMBINATORS.has(e.keyword) || all.findIndex((o) => COMBINATORS.has(o.keyword) && same(o.path, e.path)) === i,
    );
  // A type error beside a failed oneOf/anyOf at the same path comes from a branch the value never meant to take.
  const branchType = (e) =>
    e.keyword === 'type' && raw.some((o) => (o.keyword === 'oneOf' || o.keyword === 'anyOf') && same(o.path, e.path));
  for (let i = kept.length - 1; i >= 0; i--) {
    if (
      branchType(kept[i]) &&
      (kept.some(
        (o) => o !== kept[i] && !COMBINATORS.has(o.keyword) && !branchType(o) && under(o.path, kept[i].path),
      ) ||
        bad.some((b) => under(b.path, kept[i].path)))
    )
      kept.splice(i, 1);
  }
  const schemaLines = new Set();
  // A schema error on a path-field value that its pattern accepts is the schema's fault (TOPOR-02.2), not the manifest's.
  const accepted = (e) => {
    const name = e.params?.additionalProperty ?? e.propertyName ?? e.params?.propertyName;
    const hit =
      name !== undefined
        ? values.find(([, p, v, , key]) => key && v === name && same(p, [...e.path, name]))
        : values.find(([, p, , , key]) => !key && same(p, e.path));
    return hit && matches(hit[0], hit[2], hit[3]) ? hit : undefined;
  };
  // A value of the wrong type is the one finding at its path: the other errors there follow from it.
  const typed = kept.filter((e) => e.keyword === 'type');
  const schemaFaults = new Set();
  for (const e of kept) {
    const hit =
      e.keyword === 'pattern' || e.keyword === 'additionalProperties' || e.propertyName !== undefined
        ? accepted(e)
        : undefined;
    if (hit) {
      schemaLines.add(
        `TOPOR-02.2 ${zodPath(hit[1])}: the schema rejects '${hit[2]}', which its pattern accepts (${e.message})`,
      );
      schemaFaults.add(zodPath(hit[1]));
      continue;
    }
    if (e.keyword !== 'type' && typed.some((t) => same(t.path, e.path))) continue;
    // Type errors of several branches at one path are one finding: "must be string or object".
    if (e.keyword === 'type' && typed.find((t) => same(t.path, e.path)) !== e) continue;
    if (e.keyword === 'type')
      e.message = `must be ${typed
        .filter((t) => same(t.path, e.path))
        .map((t) => t.params.type)
        .join(' or ')}`;
    const named = e.params?.additionalProperty ?? e.params?.propertyName ?? e.propertyName;
    // The shape of a family (exactly current and previous) belongs to NR-87.
    // Whether an entry is a member follows from its kind: TOPOR-03.3.
    const id =
      e.path.length === 2 && e.path[0] === 'generations' && e.keyword !== 'pattern'
        ? 'NR-87'
        : e.path.length === 3 && e.path[0] === 'packages' && e.path[2] === 'member' && e.keyword === 'const'
          ? 'TOPOR-03.3'
          : 'TOPOR-02.1';
    // A combinator says only that the entry fails; the loader's message on it says why.
    const why = COMBINATORS.has(e.keyword) ? blocks.find((b) => under(b.path, e.path))?.message : undefined;
    schemaLines.add(
      `${id} ${zodPath(e.path) || '(root)'}: ${e.message}${named !== undefined ? ` '${named}'` : ''}${why ? ` (loader: "${why}")` : ''}`,
    );
  }
  // The loader and the schema accept a missing `$schema`; `check json-schemas` requires it, but does not run here.
  if (manifest.$schema === undefined) schemaLines.add('TOPOR-02.1 $schema: missing');
  findings.push(...schemaLines);

  // The loader's own rejections: a rule between fields goes to its owner; a value its pattern accepts is TOPOR-02.3; a
  // rejection the schema does not make is TOPOR-02.5.
  // One line per path: a schema line, or else the loader's first message on it.
  // A path whose schema line is an TOPOR-02.2 fault stays open: the loader may be at fault too (TOPOR-02.3).
  const seen = new Set(kept.map((e) => zodPath(e.path)).filter((p) => !schemaFaults.has(p)));
  const loaderPaths = [];
  for (const { message, path } of blocks) {
    const value = get(manifest, path);
    const owner = OWNERS.find(([pattern]) => pattern.test(message));
    if (
      onBad(path) ||
      bad.some((b) => under(b.path, path)) ||
      seen.has(zodPath(path)) ||
      loaderPaths.some((p) => under(path, p))
    )
      continue;
    seen.add(zodPath(path));
    loaderPaths.push(path);
    if (owner) {
      findings.push(`${owner[1](value)} ${zodPath(path)}: ${message}`);
      continue;
    }
    if (
      errors.some((e) => !schemaFaults.has(zodPath(e.path)) && (under(e.path, path) || same(e.path, path.slice(0, -1))))
    )
      continue;
    const onKey = /Invalid key in record/.test(message);
    const field = values.find(([, p, , , key]) => key === onKey && same(p, path));
    if (field && FORM_MESSAGES.has(message) && matches(field[0], field[2], field[3])) {
      findings.push(
        `TOPOR-02.3 ${zodPath(path)}: the loader rejects '${field[2]}', which its pattern accepts ("${message}")`,
      );
      continue;
    }
    findings.push(
      `TOPOR-02.5 ${zodPath(path) || '(root)'}: the loader rejects what the schema accepts, fix the manifest and the schema ("${message}")`,
    );
  }
  if (loadError) {
    for (const finding of findings) console.log(finding);
    console.error(
      `the manifest does not load, so TOPOR-02.2 and TOPOR-02.3 are not probed: ${loadError.trim().split('\n')[0]}`,
    );
    process.exit(2);
  }
}

const unprobed = TABLE.filter((field) => !probed.has(field));
for (const field of unprobed) console.error(`${field}: not probed, the manifest has no instance of it`);

for (const finding of findings) console.log(finding);
process.exit(unprobed.length > 0 ? 2 : findings.length > 0 ? 1 : 0);
