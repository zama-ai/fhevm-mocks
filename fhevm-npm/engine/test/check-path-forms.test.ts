import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  PATH_FORMS_LOADER_FILE,
  PATH_FORMS_SCHEMA_FILE,
  type PathFormsInput,
  type PathFormsResult,
  inspectPathForms,
  inspectPathFormsInWorkspace,
  listPathFields,
} from '../base/checks/path-forms.ts';
import { parseCli } from '../cli-options.ts';
import { npmManifestIssues } from '../manifest.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const LOADER_SOURCE = readFileSync(join(SOURCE_WORKSPACE, PATH_FORMS_LOADER_FILE), 'utf8');

type JsonObject = Record<string, any>;

/** The two docs fields, when the schema defines `docs` and the manifest holds no instance of them. */
const UNPROBED = [
  'docs.products keys: not probed, the manifest has no instance of it',
  'docs.products.*.generator: not probed, the manifest has no instance of it',
];

function realManifest(): JsonObject {
  return JSON.parse(readFileSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), 'utf8')) as JsonObject;
}

function realSchema(): JsonObject {
  return JSON.parse(readFileSync(join(SOURCE_WORKSPACE, PATH_FORMS_SCHEMA_FILE), 'utf8')) as JsonObject;
}

function inspect(input: Partial<PathFormsInput>): PathFormsResult {
  return inspectPathForms({
    manifest: input.manifest ?? realManifest(),
    schema: input.schema ?? realSchema(),
    loaderSource: LOADER_SOURCE,
    ...(input.parse === undefined ? {} : { parse: input.parse }),
  });
}

/** The findings as `check --rule` prints them. */
function lines(result: PathFormsResult): readonly string[] {
  return result.findings.map((finding) => `${finding.id} ${finding.where}: ${finding.message}`);
}

test('TOPOR-02 holds on the real tree, and is decided: the schema defines no docs field to probe', () => {
  assert.deepEqual(inspect({}), { findings: [], undecided: [] });
});

test('a docs field that the schema defines but the manifest holds no instance of is not probed: not decided', () => {
  const schema = realSchema();
  schema['properties'].docs = { type: 'object' };

  assert.deepEqual(inspect({ schema }).undecided, UNPROBED);
});

test('TOPOR-02.4: a manifest path value off its pattern is reported, with the pattern', () => {
  const manifest = realManifest();
  manifest['packages']['./hardhat/v3/e2e'].memberOf = './hardhat//v3';
  manifest['packages']['./hardhat/v2/plugin'].publishedRelPath = './hardhat/v2/plugin/out';

  assert.deepEqual(lines(inspect({ manifest })), [
    `TOPOR-02.4 packages["./hardhat/v2/plugin"].publishedRelPath (prefixedRelativePath and /\\/pkg$/): './hardhat/v2/plugin/out'`,
    `TOPOR-02.4 packages["./hardhat/v3/e2e"].memberOf (prefixedRelativePath): './hardhat//v3'`,
  ]);
});

test('TOPOR-02.1: a manifest without $schema is reported', () => {
  const manifest = realManifest();
  delete manifest['$schema'];

  assert.deepEqual(lines(inspect({ manifest })), ['TOPOR-02.1 $schema: missing']);
});

test('TOPOR-02.1: a schema that does not compile is reported, and the rest is not decided', () => {
  const schema = realSchema();
  schema['properties'].bogus = { type: 'strin' };
  const result = inspect({ schema });

  assert.equal(result.findings.length, 1);
  assert.match(
    lines(result)[0] ?? '',
    /^TOPOR-02\.1 fhevm-npm\/schemas\/npm-manifest\.schema\.json: not a valid JSON Schema/,
  );
  assert.deepEqual(result.undecided, ['the schema does not compile, so TOPOR-02.2 to TOPOR-02.6 are not decided']);
});

test('TOPOR-02.2: a path field with a pattern of its own instead of a $ref is reported', () => {
  const schema = realSchema();
  schema['$defs'].package.properties.memberOf = { type: 'string', pattern: '^\\./' };

  assert.ok(
    lines(inspect({ schema })).includes(
      "TOPOR-02.2 #/$defs/package/properties/memberOf: a string field with a pattern of its own, '^\\./'; give it a $ref to one of the four path $defs, or list it as not a path",
    ),
  );
});

test('TOPOR-02.2: the keys of a map with no $ref are reported', () => {
  const schema = realSchema();
  delete schema['properties'].packages.propertyNames;

  assert.ok(
    lines(inspect({ schema })).some((line) =>
      line.startsWith('TOPOR-02.2 #/properties/packages (keys): keys with no $ref'),
    ),
  );
});

test('TOPOR-02.2: a schema whose path pattern is stricter than TOPOR-02 rejects probes the pattern accepts', () => {
  const schema = realSchema();
  schema['$defs'].packageKey = { type: 'string', pattern: '^\\.(?:/[a-z]+)*$' };

  assert.ok(
    lines(inspect({ schema })).some((line) =>
      /^TOPOR-02\.2 packages keys \(packageKey\): rejects '\.\/a\.b\/c-d_e'/.test(line),
    ),
  );
});

test('TOPOR-02.3: a loader that accepts every value is reported for each probe the pattern rejects', () => {
  const result = inspect({ parse: () => undefined });

  assert.ok(
    lines(result).some((line) => /^TOPOR-02\.3 memberOf \[[a-z-]+\] \(prefixedRelativePath\): accepts '\.'/.test(line)),
  );
});

test('the loader names the workspace root in its form messages, never sdk/', () => {
  const manifest = realManifest();
  const family = Object.keys(manifest['generations'])[0] ?? '';
  manifest['tarballs'].relPath = '../outside';
  manifest['generations'][family].current = '../outside';
  manifest['generations'][family].previous.path = '../outside';
  manifest['generations']['../family'] = manifest['generations'][family];
  manifest['packages']['./hardhat/v3/e2e'].memberOf = '../outside';
  manifest['packages']['../outside'] = manifest['packages']['./common'];

  const messages = npmManifestIssues(manifest).map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  for (const at of ['tarballs.relPath', `generations.${family}.current`, `generations.${family}.previous.path`]) {
    assert.ok(
      messages.some((line) => line.startsWith(`${at}: `) && line.includes('the workspace root')),
      at,
    );
  }
  assert.ok(
    messages.some((line) =>
      line.endsWith('.memberOf: must be a canonical package key, relative to the workspace root'),
    ),
  );
  // zod reports a bad record key as "Invalid key in record"; the key's own message is read from the loader's source,
  // as path-forms reads it (TOPOR-02.3).
  const regexMessages = [...LOADER_SOURCE.matchAll(/\.regex\(\s*[A-Z_]+\s*,\s*'([^']+)'/g)].map((match) => match[1]);
  assert.ok(regexMessages.includes('a family is a safe directory path below the workspace root'));
  assert.deepEqual(
    regexMessages.filter((message) => /sdk/.test(message ?? '')),
    [],
  );
  assert.deepEqual(
    messages.filter((line) => /sdk/.test(line)),
    [],
  );
});

test('TOPOR-02.3: a loader form message about the workspace root still marks a value its pattern accepts', () => {
  const result = inspect({
    parse: () => {
      throw new Error(
        '✖ must be a canonical package key, relative to the workspace root\n  → at packages["./hardhat/v3/e2e"].memberOf',
      );
    },
  });

  assert.deepEqual(lines(result), [
    'TOPOR-02.3 packages["./hardhat/v3/e2e"].memberOf: the loader rejects \'./hardhat/v3\', which its pattern accepts ("must be a canonical package key, relative to the workspace root")',
  ]);
});

test('TOPOR-02.5: a loader rejection that the schema does not make, and no rule owns, is reported', () => {
  const result = inspect({
    parse: () => {
      throw new Error('✖ an unexpected rule\n  → at tarballs.relPath');
    },
  });

  assert.deepEqual(lines(result), [
    'TOPOR-02.5 tarballs.relPath: the loader rejects what the schema accepts, fix the manifest and the schema ("an unexpected rule")',
  ]);
  assert.match(result.undecided[0] ?? '', /^the manifest does not load, so TOPOR-02\.2 and TOPOR-02\.3 are not probed/);
});

test('a loader rejection that another rule owns goes to that rule: a memberOf that names no key is TOPOR-01.4', () => {
  const manifest = realManifest();
  manifest['packages']['./hardhat/v3/e2e'].memberOf = './nowhere';

  assert.deepEqual(
    lines(inspect({ manifest })).map((line) => line.split(' ')[0]),
    ['TOPOR-01.4'],
  );
});

/** The rule IDs of the findings after `mutate` changes one vendored element of the real manifest. */
function vendoredFindingIds(key: string, index: number, mutate: (element: JsonObject) => void): readonly string[] {
  const manifest = realManifest();
  mutate(manifest['packages'][key].vendored[index] as JsonObject);

  return [...new Set(lines(inspect({ manifest })).map((line) => line.split(' ')[0] ?? ''))];
}

test('VENDR-01.1, not TOPOR-02: a loader rejection that breaks a vendored declaration goes to VENDR-01.1', () => {
  const local = './host-contracts-cleartext/v14/pkg';

  assert.deepEqual(
    vendoredFindingIds(local, 2, (element) => {
      element['renamed'] = { 'absent.ts': 'cleartext-config-v14.ts' };
    }),
    ['VENDR-01.1'],
  );
  assert.deepEqual(
    vendoredFindingIds(local, 2, (element) => {
      element['renamed'] = { 'cleartext-config.ts': 'cleartext-config.ts' };
    }),
    ['VENDR-01.1'],
  );
  assert.deepEqual(
    vendoredFindingIds(local, 2, (element) => {
      element['files'] = ['cleartext-config.ts', 'other.ts'];
      element['renamed'] = { 'cleartext-config.ts': 'x.ts', 'other.ts': 'x.ts' };
    }),
    ['VENDR-01.1'],
  );
});

test('VENDR-01.1, not TOPOR-02: a schema rejection of the vendoredElement blocks that state VENDR-01.1', () => {
  const owner = './host-contracts-cleartext/v14/pkg';

  assert.deepEqual(
    vendoredFindingIds(owner, 0, (element) => {
      delete element['deployed'];
    }),
    ['VENDR-01.1'],
  );
  assert.deepEqual(
    vendoredFindingIds(owner, 1, (element) => {
      delete element['files'];
    }),
    ['VENDR-01.1'],
  );
  assert.deepEqual(
    vendoredFindingIds(owner, 0, (element) => {
      element['files'] = ['ACL.sol'];
    }),
    ['VENDR-01.1'],
  );
});

test('TOPOR-02.1: a manifest that is not a JSON object is reported, and the rest is not decided', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-path-forms-'));
  try {
    writeFileSync(join(workspace, 'npm-manifest.json'), '{nope');
    const result = inspectPathFormsInWorkspace(workspace, SOURCE_WORKSPACE);

    assert.match(lines(result)[0] ?? '', /^TOPOR-02\.1 npm-manifest\.json: not a JSON object/);
    assert.deepEqual(result.undecided, [
      'the manifest is not a JSON object, so TOPOR-02.2 to TOPOR-02.6 are not decided',
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('listPathFields prints every path field with its pattern and every non-path string field', () => {
  const parsed = parseCli(['list-path-fields']);
  assert.equal(parsed.command, 'list-path-fields');

  const entries = listPathFields();
  assert.ok(entries.includes('memberOf: prefixedRelativePath'));
  assert.ok(entries.includes('generated[].relPath: prefixedRelativePath'));
  assert.ok(entries.includes('packages keys: packageKey'));
  assert.ok(entries.some((line) => line.endsWith(': not a path')));
});
