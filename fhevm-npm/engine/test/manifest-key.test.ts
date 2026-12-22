import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { inspectNpmEqualsGit } from '../base/checks/npm-equals-git.ts';
import { consumerTest } from '../base/consumer-test.ts';
import { canPublish } from '../base/distribution-guard.ts';
import { selectForgeDependencyProjects } from '../base/forge-dependencies.ts';
import { normalizeManifestKey } from '../base/manifest-key.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { resolvePayload } from '../base/publish-render.ts';
import { resolveScaffoldPackage } from '../base/scaffold.ts';
import { inspectGitSync, recordBase, twoWayEntries } from '../base/two-way.ts';
import { versionReleases } from '../commands/version-releases.ts';
import type { NpmManifest } from '../manifest.ts';

function sampleManifest(): NpmManifest {
  return {
    packageJson: { published: { required: [], excluded: [] } },
    packages: {
      './a/pkg': {
        kind: 'published',
        name: '@scope/a',
        private: false,
        type: 'esm',
        browser: false,
        member: false,
        distribution: {
          npm: { release: 'here', since: '0.1.0' },
          git: {
            repository: 'https://github.com/org/a',
            content: { kind: 'tree' },
            history: { layout: 'lines', since: '0.1.0' },
            sync: { mode: 'one-way' },
          },
        },
      },
      './b/pkg': {
        kind: 'published',
        name: '@scope/b',
        private: false,
        type: 'esm',
        browser: false,
        member: false,
        distribution: {
          git: {
            repository: 'https://github.com/org/b',
            content: { kind: 'rendered' },
            history: { layout: 'main', since: null },
            sync: { mode: 'two-way', base: null, baseSource: null },
          },
        },
      },
    },
  };
}

describe('normalizeManifestKey', () => {
  it('normalizes missing leading ./, leading slashes, and trailing slashes while preserving . and empty string', () => {
    assert.equal(normalizeManifestKey('./a/pkg'), './a/pkg');
    assert.equal(normalizeManifestKey('a/pkg'), './a/pkg');
    assert.equal(normalizeManifestKey('/a/pkg'), './a/pkg');
    assert.equal(normalizeManifestKey('///a/pkg'), './a/pkg');
    assert.equal(normalizeManifestKey('a/pkg/'), './a/pkg');
    assert.equal(normalizeManifestKey('./a/pkg/'), './a/pkg');
    assert.equal(normalizeManifestKey('.'), '.');
    assert.equal(normalizeManifestKey('./'), '.');
    assert.equal(normalizeManifestKey(''), '');
    assert.equal(normalizeManifestKey('/'), '');
    assert.equal(normalizeManifestKey('///'), '');
  });

  it('canPublish treats a/pkg and ./a/pkg identically', () => {
    const manifest = sampleManifest();
    assert.deepEqual(canPublish({ manifest, key: 'a/pkg', to: 'npm' }), []);
    assert.deepEqual(canPublish({ manifest, key: './a/pkg', to: 'npm' }), []);
    assert.deepEqual(
      canPublish({ manifest, key: 'missing/pkg', to: 'npm' }),
      canPublish({ manifest, key: './missing/pkg', to: 'npm' }),
    );
  });

  it('twoWayEntries and recordBase treat b/pkg and ./b/pkg identically', () => {
    const manifest = sampleManifest();
    assert.deepEqual(
      twoWayEntries(manifest, ['b/pkg']).map((e) => e.key),
      ['./b/pkg'],
    );
    assert.deepEqual(
      twoWayEntries(manifest, ['./b/pkg']).map((e) => e.key),
      ['./b/pkg'],
    );

    const text = JSON.stringify(manifest, null, 2);
    const sha = 'a'.repeat(40);
    const src = 'b'.repeat(40);
    assert.equal(recordBase(text, 'b/pkg', sha, src), recordBase(text, './b/pkg', sha, src));
  });

  it('inspectGitSync reports unknown and one-way keys as undecided instead of silently passing (S1)', async () => {
    const manifest = sampleManifest();
    const unknown = await inspectGitSync('/unused', manifest, { keys: ['nosuch/pkg'] });
    assert.equal(unknown.checked.length, 0);
    assert.ok(
      unknown.undecided.some((u) => u.includes('./nosuch/pkg') && u.includes('has no two-way git destination')),
    );

    const oneWay = await inspectGitSync('/unused', manifest, { keys: ['a/pkg'] });
    assert.equal(oneWay.checked.length, 0);
    assert.ok(oneWay.undecided.some((u) => u.includes('./a/pkg') && u.includes('has no two-way git destination')));
  });

  it('all selector and check helpers treat a/pkg, ./a/pkg, and a/pkg/ identically (S5)', () => {
    const manifest = sampleManifest();
    const variants = ['a/pkg', './a/pkg', 'a/pkg/'] as const;

    const emptyFiles = new Map<string, Buffer>([['package.json', Buffer.from('{}')]]);
    for (const variant of variants) {
      const result = inspectNpmEqualsGit('/unused', manifest, [variant], {
        git: () => emptyFiles,
        npm: () => emptyFiles,
      });
      assert.equal(result.violations.length, 0);
      assert.equal(result.undecided.length, 0);
      assert.equal(result.compared.length, 1);
      assert.ok(result.compared[0]?.startsWith('./a/pkg:'));
    }

    const consumerResults = variants.map((variant) =>
      consumerTest({ workspaceRoot: '/unused', manifest, key: variant, from: 'org/a', commit: 'bad', keep: false }),
    );
    assert.deepEqual(consumerResults[0], consumerResults[1]);
    assert.deepEqual(consumerResults[1], consumerResults[2]);

    const pkgEntry = manifest.packages['./a/pkg']!;
    const loaded: readonly LoadedPackage[] = [
      {
        key: './a/pkg',
        directory: '/unused/a/pkg',
        packageJson: { name: '@scope/a', version: '0.1.0' },
        inventory: pkgEntry,
      },
    ];
    for (const variant of variants) {
      assert.equal(resolvePayload(loaded, variant).key, './a/pkg');
      assert.equal(resolveScaffoldPackage(loaded, variant).key, './a/pkg');
    }

    const forgeProjects = [
      { packageKey: './a/pkg', packageName: '@scope/a', directory: '/unused/a/pkg', dependencies: {} },
    ];
    for (const variant of variants) {
      assert.equal(selectForgeDependencyProjects(forgeProjects, variant)[0]?.packageKey, './a/pkg');
    }
  });

  it('versionReleases treats a/pkg and ./a/pkg identically', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fhevm-manifest-key-'));
    try {
      writeFileSync(
        join(dir, 'versions.json'),
        JSON.stringify({
          $schema: './fhevm-npm/schemas/versions.schema.json',
          schemaVersion: 1,
          packages: { './a/pkg': '0.1.0' },
        }),
      );
      const noGit = () => {
        throw new Error('not a git repo');
      };
      const bare = versionReleases(dir, 'a/pkg', noGit);
      const dotted = versionReleases(dir, './a/pkg', noGit);
      assert.deepEqual(bare, dotted);
      assert.equal(bare.key, './a/pkg');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
