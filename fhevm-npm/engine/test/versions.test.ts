import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  VERSIONS_FILE,
  VERSIONS_SCHEMA_REFERENCE,
  type VersionsFile,
  loadVersions,
  publishedPayloadKeys,
  validateVersionGraph,
} from '../base/versions.ts';
import { loadNpmManifest } from '../manifest.ts';
import { parseTestNpmManifest } from './helpers.ts';

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');

const manifest = () =>
  parseTestNpmManifest({
    packageJson: { published: { required: [], excluded: [] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './library/pkg': { kind: 'published', name: '@scope/library', member: true },
      './library': {
        kind: 'dev',
        name: '@scope/library-dev',
        private: true,
        member: true,
        publishedRelPath: './library/pkg',
      },
      './plugin/pkg': { kind: 'published', name: '@scope/plugin', member: true },
    },
  });

const versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: VERSIONS_SCHEMA_REFERENCE,
  schemaVersion: 1 as const,
  packages,
});

test('every kind: published payload needs a central version, in manifest order', () => {
  assert.deepEqual(publishedPayloadKeys(manifest()), ['./library/pkg', './plugin/pkg']);
  assert.deepEqual(
    validateVersionGraph(manifest(), versions({ './library/pkg': '1.2.3', './plugin/pkg': '0.4.0' })),
    [],
  );
});

test('coverage is checked both ways: a payload without an entry, an entry without a payload', () => {
  const missing = validateVersionGraph(manifest(), versions({ './library/pkg': '1.2.3' }));
  assert.deepEqual(missing, [
    {
      rule: 'VERSR-01',
      subRule: 'VERSR-01.2',
      packageKey: `./${VERSIONS_FILE}`,
      message: `'./plugin/pkg' is a published payload with no entry here`,
    },
  ]);
  const extra = validateVersionGraph(
    manifest(),
    versions({ './library/pkg': '1.2.3', './plugin/pkg': '0.4.0', './library': '0.0.0' }),
  );
  assert.deepEqual(
    extra.map((violation) => [violation.rule, violation.packageKey]),
    [['VERSR-01', `./${VERSIONS_FILE}`]],
  );
  // VERSR-01 also covers SemVer and order: the message says this one is the coverage violation.
  assert.match(extra[0]?.message ?? '', /is not a published payload/);
});

test('values must be canonical SemVer; the order must follow the manifest', () => {
  const ranged = validateVersionGraph(manifest(), versions({ './library/pkg': '^1.2.3', './plugin/pkg': '0.4.0' }));
  assert.deepEqual(
    ranged.map((violation) => violation.rule),
    ['VERSR-01'],
  );
  assert.match(ranged[0]?.message ?? '', /not canonical SemVer/);
  const reordered = validateVersionGraph(manifest(), versions({ './plugin/pkg': '0.4.0', './library/pkg': '1.2.3' }));
  assert.deepEqual(reordered, [
    {
      rule: 'VERSR-01',
      subRule: 'VERSR-01.3',
      packageKey: `./${VERSIONS_FILE}`,
      message: 'entries must follow npm-manifest.json order: ./library/pkg, ./plugin/pkg',
    },
  ]);
});

test('loadVersions reads the file at the workspace root and rejects a wrong shape outright', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-versions-'));
  try {
    assert.throws(() => loadVersions(root), /is missing at the workspace root/);
    writeFileSync(join(root, VERSIONS_FILE), JSON.stringify({ schemaVersion: 1, packages: {} }));
    assert.throws(() => loadVersions(root), new RegExp(VERSIONS_FILE));
    writeFileSync(join(root, VERSIONS_FILE), JSON.stringify(versions({ './plugin/pkg': '0.4.0' })));
    assert.deepEqual(loadVersions(root).packages, { './plugin/pkg': '0.4.0' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('VERSR-01.1: a numeric prerelease identifier with a leading zero is not canonical, in the real tree', () => {
  const real = loadVersions(SOURCE_WORKSPACE);
  const [key] = Object.keys(real.packages);
  if (key === undefined) throw new Error('versions.json lists no package');
  const mutant = versions({ ...real.packages, [key]: '0.14.2-01' });
  const found = validateVersionGraph(loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json')), mutant);
  assert.deepEqual(
    found.map((violation) => violation.message),
    [`'${key}' is "0.14.2-01", not canonical SemVer (x.y.z or x.y.z-pre)`],
  );
});
