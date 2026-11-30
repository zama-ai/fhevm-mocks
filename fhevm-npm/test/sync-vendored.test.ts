import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { syncPinnedVendored, unreadableTreeMessage } from '../base/sync-vendored.ts';
import { vendoredDigest } from '../base/vendored-digest.ts';
import { type Downloader, PinnedTreeDownloadError, pinnedTreeCacheRoot } from '../base/vendored-download.ts';
import { parseTestNpmManifest } from './helpers.ts';

const source = {
  repository: 'https://github.com/zama-ai/fhevm',
  commit: '4322b501d2a24373a2bf2849d4e2d425541cf45e',
  from: 'host-contracts/contracts',
};

test('a failed download is reported as it is, with no hint about the cache it never reached', () => {
  const message = unreadableTreeMessage(source, new PinnedTreeDownloadError('cannot download it'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: cannot download it',
  );
});

test('any other failure to read the tree names the download cache, which a pruned temp directory can empty', () => {
  const message = unreadableTreeMessage(source, new Error('host-contracts/contracts does not exist'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: ' +
      'host-contracts/contracts does not exist. If this looks like the pinned tree is empty, the download cache ' +
      `was probably pruned: delete ${pinnedTreeCacheRoot()} and run again.`,
  );
});

////////////////////////////////////////////////////////////////////////////////
// CI mode
////////////////////////////////////////////////////////////////////////////////

const ZAMA_CONFIG = 'pragma solidity ^0.8.24;\nlibrary ZamaConfig {}\n';

/** A downloader that records each call and fails it, as an unreachable private repository does. */
function unreachable(calls: string[]): Downloader {
  return (url) => {
    calls.push(url);
    throw new PinnedTreeDownloadError(`cannot download '${url}'`);
  };
}

/**
 * A workspace with one dev package pinning `./internal/zama-config`. The copy on disk is what the
 * recorded digest says, unless `edited` is set.
 */
function workspace(input: { readonly ci?: 'digest-only'; readonly edited?: boolean }): {
  readonly root: string;
  readonly sync: (options: {
    readonly ci: boolean;
    readonly download: Downloader;
  }) => ReturnType<typeof syncPinnedVendored>;
} {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-vendored-'));
  const copy = join(root, 'gen', 'internal', 'zama-config');

  mkdirSync(copy, { recursive: true });
  mkdirSync(join(root, 'gen', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');
  writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
  writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
  writeFileSync(join(copy, 'ZamaConfig.sol'), ZAMA_CONFIG);

  const digest = vendoredDigest(copy);

  if (input.edited === true) writeFileSync(join(copy, 'ZamaConfig.sol'), `${ZAMA_CONFIG}// edited\n`);

  const manifest = parseTestNpmManifest({
    packageJson: { published: { required: ['name'], excluded: ['private'] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './gen': {
        kind: 'dev',
        name: 'gen-dev',
        private: true,
        member: true,
        publishedRelPath: './gen/pkg',
        vendored: [
          {
            relPath: './internal/zama-config',
            source: {
              repository: 'https://github.com/zama-ai/fhevm',
              tag: 'v0.14.7',
              commit: source.commit,
              from: 'library-solidity/config',
              digest,
              ...(input.ci === undefined ? {} : { ci: input.ci }),
            },
            reason: 'r',
          },
        ],
      },
      './gen/pkg': { kind: 'published', name: 'gen', member: false },
    },
  });

  return {
    root,
    sync: ({ ci, download }) =>
      syncPinnedVendored({
        workspaceRoot: root,
        manifest,
        check: false,
        ci,
        download,
        cacheRoot: join(root, '.cache'),
      }),
  };
}

test('in CI mode, a digest-only pin is not downloaded: its copies are checked against the recorded digest, and a note says so', () => {
  const { root, sync } = workspace({ ci: 'digest-only' });
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.deepEqual(calls, []);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.written, []);
    assert.deepEqual(result.notes, [
      'gen/internal/zama-config: not compared with https://github.com/zama-ai/fhevm at v0.14.7 in CI mode, ' +
        'because npm-manifest.json sets "ci": "digest-only" on it; its copies match the recorded digest. Run ' +
        "'fhevm-npm sync vendored' where gh can read that repository to compare them with upstream.",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('in CI mode, a digest-only pin whose copies were edited still fails, on the digest', () => {
  const { root, sync } = workspace({ ci: 'digest-only', edited: true });
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.deepEqual(calls, []);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]?.rule, 'NR-42a');
    assert.match(
      result.violations[0]?.message ?? '',
      /^\.\/internal\/zama-config: content is sha256-.*, but npm-manifest\.json records sha256-/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('outside CI mode, a digest-only pin is downloaded and compared with upstream as usual', () => {
  const { root, sync } = workspace({ ci: 'digest-only' });
  try {
    const calls: string[] = [];
    const result = sync({ ci: false, download: unreachable(calls) });

    assert.equal(calls.length, 1);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /^unable to read https:\/\/github\.com\/zama-ai\/fhevm/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('in CI mode, a pin without "ci": "digest-only" is still downloaded, so it fails where upstream is unreachable', () => {
  const { root, sync } = workspace({});
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.equal(calls.length, 1);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /^unable to read https:\/\/github\.com\/zama-ai\/fhevm/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
