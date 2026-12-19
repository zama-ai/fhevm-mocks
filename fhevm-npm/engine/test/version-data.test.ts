import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { releaseRecords } from '../base/releases.ts';
import { derivedPlaces, formatDerivedPlaces } from '../base/version-places.ts';
import { formatVersionReleases, versionReleases } from '../commands/version-releases.ts';
import { releaseLineHeader } from '../commands/version-list.ts';
import { type NpmManifest, loadNpmManifest } from '../manifest.ts';

const WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(WORKSPACE, 'npm-manifest.json'));

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });

/** A repository whose workspace root is the folder `sdk`, holding one package `./pkg`. */
function repository(): { readonly root: string; readonly workspace: string } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-releases-'));
  const workspace = join(root, 'sdk');
  mkdirSync(join(workspace, 'pkg'), { recursive: true });
  git(root, 'init', '--quiet', '--initial-branch=main');
  writeFileSync(
    join(workspace, 'versions.json'),
    `${JSON.stringify({ $schema: './fhevm-npm/schemas/versions.schema.json', schemaVersion: 1, packages: { './pkg': '0.2.0' } })}\n`,
  );
  return { root, workspace };
}

function commitVersion(root: string, workspace: string, version: string, tag?: string): void {
  writeFileSync(join(workspace, 'pkg', 'package.json'), `${JSON.stringify({ name: 'pkg', version })}\n`);
  git(root, 'add', '-A');
  git(root, 'commit', '--quiet', '-m', version);
  if (tag !== undefined) git(root, 'tag', tag);
}

test('VERSD-04: version releases lists each release, its commit, and whether HEAD reaches it', () => {
  const { root, workspace } = repository();
  try {
    commitVersion(root, workspace, '0.1.0', 'v0.1.0');
    git(root, 'checkout', '--quiet', '-b', 'side');
    commitVersion(root, workspace, '0.1.1', 'v0.1.1');
    git(root, 'checkout', '--quiet', 'main');
    // The tag's version is not the package's: not a release of it.
    git(root, 'tag', 'v0.3.0');
    commitVersion(root, workspace, '0.2.0', 'v0.2.0');
    const head = git(root, 'rev-parse', 'v0.2.0').trim();

    const releases = releaseRecords(workspace, './pkg');
    assert.deepEqual(
      releases.map(({ version, reachable }) => [version, reachable]),
      [
        ['0.1.0', true],
        ['0.1.1', false],
        ['0.2.0', true],
      ],
    );
    assert.equal(releases.at(-1)!.commit, head);
    assert.match(
      formatVersionReleases(versionReleases(workspace, './pkg')),
      new RegExp(`^0\\.2\\.0  v0\\.2\\.0  ${head}  reached by HEAD$`, 'm'),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('VERSD-04: without a v* tag, the releases are not known', () => {
  const { root, workspace } = repository();
  try {
    commitVersion(root, workspace, '0.2.0');
    const result = versionReleases(workspace, './pkg');
    assert.deepEqual(result, { kind: 'not-known', key: './pkg', reason: 'the repository holds no v* tag' });
    assert.throws(() => versionReleases(workspace, './other'), /'\.\/other' has no central version/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('VERSD-02: version list --places prints each place VERSR-02 lists, with its writer and rule', () => {
  const places = derivedPlaces(WORKSPACE, MANIFEST);
  const rules = new Set(places.map((place) => place.rule));
  assert.deepEqual([...rules].sort(), ['VERSR-02.1', 'VERSR-02.2', 'VERSR-02.3', 'VERSR-02.4', 'VERSR-02.5']);
  assert.ok(
    places.some(
      (place) =>
        place.file === './foundry/forge-fhevm-std/pkg/src/StdFhevmVersion.sol' &&
        place.rule === 'VERSR-02.3' &&
        place.writer.includes('npm run generate:version'),
    ),
  );
  // A previous generation is a frozen copy: nothing writes its places.
  const frozen = places.filter((place) => place.file.startsWith('./host-contracts-cleartext/v13/'));
  assert.ok(frozen.length > 0 && frozen.every((place) => place.writer === 'none (previous generation)'));
  assert.match(formatDerivedPlaces(places), /^FILE +FIELD +VALUE +WRITER +RULE$/m);
});

test('VERSD-05: the version list header names the branch release line, or why it is absent', () => {
  assert.equal(releaseLineHeader(WORKSPACE, MANIFEST), 'Branch release line: 0.14 (release branch release/0.14.x)');
  const noGenerations: NpmManifest = { ...MANIFEST, generations: undefined };
  assert.equal(releaseLineHeader(WORKSPACE, noGenerations), 'Branch release line: none (no generations)');
});
