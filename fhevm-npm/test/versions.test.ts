import type { TestManifestEntry } from './helpers.ts';
import type { NpmManifest } from '../manifest.ts';
import type { VersionsFile } from '../base/versions.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  VERSIONS_FILE,
  VERSIONS_SCHEMA_REFERENCE,
  loadVersions,
  publishedPayloadKeys,
  validateVersionGraph,
} from '../base/versions.ts';
import { parseTestNpmManifest } from './helpers.ts';

const _manifest = (): NpmManifest =>
  parseTestNpmManifest({
    packageJson: {
      published: {
        required: [],
        excluded: [],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        name: 'workspace',
        private: true,
        member: false,
      },
      './library/pkg': {
        kind: 'published',
        name: '@scope/library',
        member: true,
      },
      './library': {
        kind: 'dev',
        name: '@scope/library-dev',
        private: true,
        member: true,
        publishedRelPath: './library/pkg',
      },
      './plugin/pkg': {
        kind: 'published',
        name: '@scope/plugin',
        member: true,
      },
    },
  });

const _versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: VERSIONS_SCHEMA_REFERENCE,
  schemaVersion: 1 as const,
  packages,
});

test('every kind: published payload needs a central version, in manifest order', () => {
  assert.deepEqual(publishedPayloadKeys(_manifest()), ['./library/pkg', './plugin/pkg']);
  assert.deepEqual(
    validateVersionGraph(
      _manifest(),
      _versions({
        './library/pkg': '1.2.3',
        './plugin/pkg': '0.4.0',
      }),
    ),
    [],
  );
});

test('coverage is checked both ways: a payload without an entry, an entry without a payload', () => {
  const missing = validateVersionGraph(_manifest(), _versions({ './library/pkg': '1.2.3' }));
  assert.deepEqual(missing, [
    {
      rule: 'NR-36',
      packageKey: `./${VERSIONS_FILE}`,
      message: `'./plugin/pkg' is a published payload with no entry here`,
    },
  ]);
  const extra = validateVersionGraph(
    _manifest(),
    _versions({
      './library/pkg': '1.2.3',
      './plugin/pkg': '0.4.0',
      './library': '0.0.0',
    }),
  );
  assert.deepEqual(
    extra.map((violation: Violation) => [violation.rule, violation.packageKey]),
    [['NR-36', `./${VERSIONS_FILE}`]],
  );
  // NR-36 also covers SemVer and order: the message says this one is the coverage violation.
  assert.match(extra[0]?.message ?? '', /is not a published payload/);
});

test('values must be canonical SemVer; the order must follow the manifest', () => {
  const ranged = validateVersionGraph(
    _manifest(),
    _versions({
      './library/pkg': '^1.2.3',
      './plugin/pkg': '0.4.0',
    }),
  );
  assert.deepEqual(
    ranged.map((violation: Violation) => violation.rule),
    ['NR-36'],
  );
  assert.match(ranged[0]?.message ?? '', /not canonical SemVer/);
  const reordered = validateVersionGraph(
    _manifest(),
    _versions({
      './plugin/pkg': '0.4.0',
      './library/pkg': '1.2.3',
    }),
  );
  assert.deepEqual(reordered, [
    {
      rule: 'NR-36',
      packageKey: `./${VERSIONS_FILE}`,
      message: 'entries must follow npm-manifest.json order: ./library/pkg, ./plugin/pkg',
    },
  ]);
});

test('a generation has its own major.minor, and every other payload has the version of the current generation', () => {
  const dev = (directory: string, publishedRelPath: string): TestManifestEntry => ({
    kind: 'dev',
    name: `@scope/${directory}-dev`,
    private: true,
    member: true,
    publishedRelPath,
  });
  const generations = parseTestNpmManifest({
    packageJson: {
      published: {
        required: [],
        excluded: [],
      },
    },
    generations: {
      host: {
        current: './host/v14',
        previous: './host/v13',
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        name: 'workspace',
        private: true,
        member: false,
      },
      './host/v13/pkg': {
        kind: 'published',
        name: '@scope/host',
        member: false,
      },
      './host/v13': dev('host-v13', './host/v13/pkg'),
      './host/v14/pkg': {
        kind: 'published',
        name: '@scope/host',
        member: true,
      },
      './host/v14': dev('host-v14', './host/v14/pkg'),
      './plugin/pkg': {
        kind: 'published',
        name: '@scope/plugin',
        member: true,
      },
    },
  });
  const messages = (previous: string, current: string, plugin: string): string[] =>
    validateVersionGraph(
      generations,
      _versions({
        './host/v13/pkg': previous,
        './host/v14/pkg': current,
        './plugin/pkg': plugin,
      }),
    ).map((violation: Violation) => violation.message);

  assert.deepEqual(messages('0.13.1', '0.14.3', '0.14.3'), []);
  assert.deepEqual(messages('0.13.1', '0.14.3-0', '0.14.3-0'), []);
  assert.deepEqual(messages('0.13.1', '0.99.0', '0.99.0'), [
    `'./host/v14/pkg' is "0.99.0", but v14 is released as 0.14.x`,
  ]);
  assert.deepEqual(messages('0.14.0', '0.14.3', '0.14.3'), [
    `'./host/v13/pkg' is "0.14.0", but v13 is released as 0.13.x`,
  ]);
  // One payload bumped alone, whichever it is.
  assert.deepEqual(messages('0.13.1', '0.14.2', '0.14.3'), [
    `'./plugin/pkg' is "0.14.3", but './host/v14/pkg' is "0.14.2": the packages of a generation are released ` +
      'together, so give them all the same version, even those that did not change',
  ]);
  assert.equal(messages('0.13.1', '0.14.3', '0.14.2').length, 1);
  // A value that is not SemVer is reported once, as such.
  assert.equal(messages('0.13.1', '0.14.3', '^0.14.3').length, 1);
  assert.equal(messages('0.13.1', '0.14', '0.14.3').length, 1);
});

test('loadVersions reads the file at the workspace root and rejects a wrong shape outright', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-versions-'));
  try {
    assert.throws(() => loadVersions(root), /is missing at the workspace root/);
    writeFileSync(
      join(root, VERSIONS_FILE),
      JSON.stringify({
        schemaVersion: 1,
        packages: {},
      }),
    );
    assert.throws(() => loadVersions(root), new RegExp(VERSIONS_FILE));
    writeFileSync(join(root, VERSIONS_FILE), JSON.stringify(_versions({ './plugin/pkg': '0.4.0' })));
    assert.deepEqual(loadVersions(root).packages, { './plugin/pkg': '0.4.0' });
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});
