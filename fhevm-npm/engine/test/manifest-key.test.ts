import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { canPublish } from '../base/distribution-guard.ts';
import { normalizeManifestKey } from '../base/manifest-key.ts';
import { recordBase, twoWayEntries } from '../base/two-way.ts';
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
