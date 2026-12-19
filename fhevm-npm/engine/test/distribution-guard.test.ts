import type { NpmManifest } from '../manifest.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { canPublish, releaseBranch } from '../base/distribution-guard.ts';
import { loadNpmManifest } from '../manifest.ts';

// The publish guard (DISTD-15, DISTR-06): a payload goes to npmjs.com only when the manifest marks it npm-published,
// and only from the VERSD-05 release branch.

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const CLI = join(WORKSPACE_ROOT, 'fhevm-npm', 'fhevm-npm.ts');
const MANIFEST = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
const RELEASE = releaseBranch(MANIFEST);
const RELEASE_REF = `refs/heads/${'branch' in RELEASE ? RELEASE.branch : ''}`;

function withGenerations(generations: NpmManifest['generations']): NpmManifest {
  return { ...MANIFEST, generations };
}

test('the release branch is the VERSD-05 line of the current generation', () => {
  assert.deepEqual(releaseBranch(MANIFEST), { branch: 'release/0.14.x' });
});

test('an npm-published payload may be published to npm, from its release branch', () => {
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'npm' }), []);
  assert.deepEqual(
    canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'npm', ref: RELEASE_REF }),
    [],
  );
});

test('the Hardhat 2 plugin, npm.release none, is refused', () => {
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v2/plugin/pkg', to: 'npm' }), [
    './hardhat/v2/plugin/pkg has npm.release none: this branch does not publish it to npmjs.com (DISTD-04)',
  ]);
});

test('a Git-only payload, an entry with no distribution, and an unknown key are refused', () => {
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v3/fhevm-hardhat-template/pkg', to: 'npm' }), [
    './hardhat/v3/fhevm-hardhat-template/pkg has no npm destination: its distribution does not name npm (DISTD-04)',
  ]);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './host-contracts-cleartext/v13/pkg', to: 'npm' }), [
    './host-contracts-cleartext/v13/pkg has no npm destination: it has no distribution (DISTD-04)',
  ]);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './common', to: 'npm' }), [
    './common has no npm destination: it has no distribution (DISTD-04)',
  ]);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './nowhere/pkg', to: 'npm' }), [
    "'./nowhere/pkg' is not an entry of npm-manifest.json",
  ]);
});

test('DISTR-06.2: a run on any ref but the release branch is refused', () => {
  assert.deepEqual(
    canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'npm', ref: 'refs/heads/main' }),
    [
      'the run is on refs/heads/main; publishing is allowed only from refs/heads/release/0.14.x, the VERSD-05 release branch',
    ],
  );
  assert.deepEqual(
    canPublish({
      manifest: MANIFEST,
      key: './foundry/forge-fhevm-std/pkg',
      to: 'npm',
      ref: 'refs/heads/release/0.13.x',
    }),
    [
      'the run is on refs/heads/release/0.13.x; publishing is allowed only from refs/heads/release/0.14.x, the VERSD-05 release branch',
    ],
  );
});

test('DISTR-06.2: with no branch release line, every run is refused', () => {
  const none = withGenerations(undefined);
  assert.deepEqual(releaseBranch(none), { reason: 'the manifest has no generations' });
  assert.deepEqual(canPublish({ manifest: none, key: './foundry/forge-fhevm-std/pkg', to: 'npm', ref: RELEASE_REF }), [
    'there is no VERSD-05 release branch (the manifest has no generations), so every run is refused',
  ]);
  const neverReleased = withGenerations({
    'host-contracts-cleartext': {
      current: './host-contracts-cleartext/v15',
      previous: { path: './host-contracts-cleartext/v14', origin: null },
    },
  });
  assert.deepEqual(releaseBranch(neverReleased), {
    reason: 'every current generation will never be released',
  });
});

test('git: a payload with a git destination may go there; one with no distribution may not (DISTI-10)', () => {
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'git' }), []);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v3/fhevm-hardhat-template/pkg', to: 'git' }), []);
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './common', to: 'git' }), [
    './common has no git destination: it has no distribution (DISTD-01)',
  ]);
  assert.deepEqual(
    canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'git', ref: 'refs/heads/main' }),
    [
      'the run is on refs/heads/main; publishing is allowed only from refs/heads/release/0.14.x, the VERSD-05 release branch',
    ],
  );
});

test('soldeer: a payload with a soldeer destination may go there; a Git-only one may not (DISTI-10)', () => {
  assert.deepEqual(
    canPublish({ manifest: MANIFEST, key: './foundry/forge-fhevm-std/pkg', to: 'soldeer', ref: RELEASE_REF }),
    [],
  );
  assert.deepEqual(canPublish({ manifest: MANIFEST, key: './hardhat/v3/fhevm-hardhat-template/pkg', to: 'soldeer' }), [
    './hardhat/v3/fhevm-hardhat-template/pkg has no soldeer destination: its distribution does not name soldeer (DISTD-01)',
  ]);
});

test('the CLI: distribution can-publish exits 0 on an npm-published key, 1 on the Hardhat 2 plugin', () => {
  const run = (args: readonly string[]) =>
    spawnSync(process.execPath, [CLI, 'distribution', 'can-publish', ...args], { encoding: 'utf8' });

  const yes = run(['./foundry/forge-fhevm-std/pkg', '--to', 'npm', '--ref', RELEASE_REF]);
  assert.equal(yes.status, 0, yes.stderr);
  assert.match(yes.stdout, /\.\/foundry\/forge-fhevm-std\/pkg may be published to npm/);

  const no = run(['./hardhat/v2/plugin/pkg', '--to', 'npm']);
  assert.equal(no.status, 1);
  assert.match(no.stderr, /npm\.release none/);

  const ref = run(['./foundry/forge-fhevm-std/pkg', '--to', 'npm', '--ref', 'refs/heads/topic']);
  assert.equal(ref.status, 1);
  assert.match(ref.stderr, /the run is on refs\/heads\/topic/);

  const git = run(['./hardhat/v3/fhevm-hardhat-template/pkg', '--to', 'git']);
  assert.equal(git.status, 0, git.stderr);
  assert.match(git.stdout, /may be published to git/);

  const soldeer = run(['./hardhat/v3/fhevm-hardhat-template/pkg', '--to', 'soldeer']);
  assert.equal(soldeer.status, 1);
  assert.match(soldeer.stderr, /has no soldeer destination/);

  const unknown = run(['./foundry/forge-fhevm-std/pkg', '--to', 'ftp']);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /--to ftp: use one of npm, git, soldeer/);
});
