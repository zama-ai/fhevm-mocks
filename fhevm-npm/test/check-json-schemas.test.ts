import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { generationFamilies, liveGenerationNames } from '../base/checks/generations.ts';
import { checkJsonSchemas } from '../commands/check-json-schemas.ts';
import { loadNpmManifest } from '../manifest.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..');
const MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));
const ROOT_JSON_FILES = [
  'npm-manifest.json',
  'versions.json',
  'cleartext-config.json',
  'fhevm-chains.config.json',
  'fhevm-network-groups.config.json',
] as const;
// Derived from npm-manifest.json#generations, never spelled out: a rotation retires a generation
// directory, and a literal 'v12' here turns that into an ENOENT in a test that is about schemas.
const EXPORT_MANIFESTS = generationFamilies(MANIFEST).flatMap((family) =>
  liveGenerationNames(family).map((name) => join(family.family, name, 'export.manifest.json')),
);

function makeWorkspace(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-json-schemas-'));
  for (const file of ROOT_JSON_FILES) cpSync(join(SOURCE_WORKSPACE, file), join(workspace, file));
  cpSync(join(SOURCE_WORKSPACE, 'fhevm-npm', 'schemas'), join(workspace, 'fhevm-npm', 'schemas'), {
    recursive: true,
  });
  for (const file of EXPORT_MANIFESTS) {
    mkdirSync(dirname(join(workspace, file)), { recursive: true });
    cpSync(join(SOURCE_WORKSPACE, file), join(workspace, file));
  }
  return workspace;
}

function report(workspaceRoot: string) {
  return checkJsonSchemas({ workspaceRoot, manifest: MANIFEST });
}

test('validates every real central schema and JSON configuration file', () => {
  const workspace = makeWorkspace();
  try {
    const result = report(workspace);
    assert.deepEqual(result.violations, []);
    assert.equal(result.checkedPackageKeys.length, 13);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('reports the JSON file and precise instance path for a schema violation', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'fhevm-network-groups.config.json');
    const config = JSON.parse(readFileSync(path, 'utf8')) as {
      groups: { devnet: { relayerUrl: string } };
    };
    config.groups.devnet.relayerUrl = 'not-a-url';
    writeFileSync(path, JSON.stringify(config));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'json-schema-validation' &&
          violation.packageKey === './fhevm-network-groups.config.json' &&
          violation.message.includes('/groups/devnet/relayerUrl'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

function previousViolations(previous: unknown): readonly string[] {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'npm-manifest.json');
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
      generations: Record<string, { current: string; previous?: unknown }>;
    };
    const family = manifest.generations['host-contracts-cleartext'];
    assert.ok(family !== undefined);
    family.previous = previous;
    writeFileSync(path, JSON.stringify(manifest));
    return report(workspace)
      .violations.filter((violation) => violation.packageKey === './npm-manifest.json')
      .map((violation) => violation.message);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

test('the schema takes a previous generation as a path and an origin', () => {
  const path = './host-contracts-cleartext/v12';
  const origin = {
    repository: 'https://github.com/zama-ai/fhevm-mocks',
    branch: 'release/0.12.x',
    pin: { commit: 'a'.repeat(40), tag: 'v0.12.3' },
    differs: ['package.json', 'pkg/package.json'],
  };
  assert.deepEqual(previousViolations({ path, origin: null }), []);
  assert.deepEqual(previousViolations({ path, origin }), []);

  const rejected: readonly unknown[] = [
    path,
    { path },
    { origin: null },
    { path, origin: null, extra: 1 },
    { path, origin: { ...origin, repository: '' } },
    { path, origin: { ...origin, branch: undefined } },
    { path, origin: { ...origin, pin: { commit: 'abc' } } },
    { path, origin: { ...origin, pin: { commit: 'A'.repeat(40) } } },
    { path, origin: { ...origin, pin: { commit: 'a'.repeat(40), tag: '0.12.3' } } },
    { path, origin: { ...origin, pin: { commit: 'a'.repeat(40), extra: 1 } } },
    { path, origin: { ...origin, differs: undefined } },
    { path, origin: { ...origin, differs: ['./package.json'] } },
    { path, origin: { ...origin, differs: ['a', 'a'] } },
    { path, origin: { ...origin, extra: 1 } },
  ];
  for (const previous of rejected) {
    assert.notDeepEqual(previousViolations(previous), [], JSON.stringify(previous));
  }
});

test('requires local schema references and rejects orphan schemas', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'cleartext-config.json');
    const config = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    delete config.$schema;
    writeFileSync(path, JSON.stringify(config));

    const violations = report(workspace).violations;
    assert.ok(
      violations.some(
        (violation) => violation.rule === 'json-schema-reference' && violation.packageKey === './cleartext-config.json',
      ),
    );
    assert.ok(
      violations.some(
        (violation) =>
          violation.rule === 'json-schema-coverage' &&
          violation.packageKey === './fhevm-npm/schemas/cleartext-config.schema.json',
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('validates every discovered export manifest', () => {
  const workspace = makeWorkspace();
  try {
    const relPath = join('host-contracts-cleartext', 'v13', 'export.manifest.json');
    const path = join(workspace, relPath);
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    manifest.packageSpecifier = 42;
    writeFileSync(path, JSON.stringify(manifest));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'json-schema-validation' &&
          violation.packageKey === `./${relPath}` &&
          violation.message.includes('/packageSpecifier'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('rejects a malformed schema document', () => {
  const workspace = makeWorkspace();
  try {
    const path = join(workspace, 'fhevm-npm', 'schemas', 'fhevm-chains.config.schema.json');
    const schema = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
    schema.unknownSchemaKeyword = true;
    writeFileSync(path, JSON.stringify(schema));

    assert.ok(
      report(workspace).violations.some(
        (violation) =>
          violation.rule === 'json-schema-document' &&
          violation.packageKey === './fhevm-npm/schemas/fhevm-chains.config.schema.json' &&
          violation.message.includes('unknown keyword'),
      ),
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});
