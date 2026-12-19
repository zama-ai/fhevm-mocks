import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  type GitRunner,
  centralDiffAgainstHead,
  classifyWorktree,
  formatPlan,
  planDerivedWrites,
  planVersionApply,
} from '../base/version-apply.ts';
import type { ConsumerLockPin } from '../base/checks/consumer-lockfiles.ts';
import type { GeneratedVersionFile, InstallationLock } from '../base/version-check.ts';
import type { VersionsFile } from '../base/versions.ts';
import { HH_V2_CONSTANTS_FILE } from '../commands/sync-hh-v2-constants.ts';
import { loadNpmManifest } from '../manifest.ts';
import { loadedPackage } from './helpers.ts';

const versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: './fhevm-npm/schemas/versions.schema.json',
  schemaVersion: 1,
  packages,
});

/** A throwaway repository whose `sdk/` holds the central file, committed at the given versions. */
function repoWithCentral(committed: Record<string, string>): { readonly root: string; readonly workspace: string } {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-apply-'));
  const workspace = join(root, 'sdk');
  mkdirSync(workspace);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q');
  writeFileSync(join(workspace, 'versions.json'), JSON.stringify(versions(committed), null, 2));
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'central');
  return { root, workspace };
}

test('the worktree is clean, carries only the central edit, or is dirty with the offending paths', () => {
  const { root, workspace } = repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    assert.deepEqual(classifyWorktree(workspace), { kind: 'clean' });
    writeFileSync(join(workspace, 'versions.json'), JSON.stringify(versions({ './plugin/pkg': '0.13.1' }), null, 2));
    assert.deepEqual(classifyWorktree(workspace), { kind: 'central-edit' });
    writeFileSync(join(workspace, 'stray.txt'), 'x');
    assert.deepEqual(classifyWorktree(workspace), { kind: 'dirty', paths: ['sdk/versions.json', 'sdk/stray.txt'] });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a staged central edit is dirty too: the operation wants the unstaged file it can diff against HEAD', () => {
  const { root, workspace } = repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    writeFileSync(join(workspace, 'versions.json'), JSON.stringify(versions({ './plugin/pkg': '0.13.1' }), null, 2));
    execFileSync('git', ['add', '.'], { cwd: root });
    assert.equal(classifyWorktree(workspace).kind, 'dirty');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the central diff lists forward moves and new entries, and refuses a version that does not increase', () => {
  const { root, workspace } = repoWithCentral({ './plugin/pkg': '0.13.0', './library/pkg': '1.0.0' });
  try {
    const edited = versions({ './plugin/pkg': '0.13.1', './library/pkg': '1.0.0', './new/pkg': '0.1.0' });
    assert.deepEqual(centralDiffAgainstHead(workspace, edited), [
      { key: './plugin/pkg', from: '0.13.0', to: '0.13.1' },
      { key: './new/pkg', to: '0.1.0' },
    ]);
    const prerelease = versions({ './plugin/pkg': '0.14.0-alpha.0', './library/pkg': '1.0.0' });
    assert.equal(centralDiffAgainstHead(workspace, prerelease)[0]?.to, '0.14.0-alpha.0');
    const backwards = versions({ './plugin/pkg': '0.12.9', './library/pkg': '1.0.0' });
    assert.throws(() => centralDiffAgainstHead(workspace, backwards), /only moves forward/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--allow-downgrade accepts a version that does not increase, such as a release turned prerelease', () => {
  const { root, workspace } = repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    // SemVer §11 sorts a prerelease below its own release, so this reads as a downgrade even though it is
    // the ordinary way to reopen an unpublished version for more prereleases.
    const reopened = versions({ './plugin/pkg': '0.13.0-0' });
    assert.throws(() => centralDiffAgainstHead(workspace, reopened), /only moves forward/);
    assert.deepEqual(centralDiffAgainstHead(workspace, reopened, true), [
      { key: './plugin/pkg', from: '0.13.0', to: '0.13.0-0' },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the plan names every derived field that disagrees: package.json versions and lockfile member lines', () => {
  const plugin = loadedPackage(
    './cluster/plugin/pkg',
    { kind: 'published', name: '@scope/plugin', member: true, memberOf: './cluster' },
    { name: '@scope/plugin', version: '0.13.0' },
  );
  const library = loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true },
    {
      name: '@scope/library',
      version: '1.0.0',
    },
  );
  const locks: InstallationLock[] = [
    { rootKey: '.', rootDirectory: '/workspace', entries: { 'library/pkg': { version: '1.0.0' } } },
    {
      rootKey: './cluster',
      rootDirectory: '/workspace/cluster',
      entries: { 'plugin/pkg': { version: '0.13.0' }, '../library/pkg': { version: '1.0.0' } },
    },
  ];
  const central = versions({ './library/pkg': '1.0.0', './cluster/plugin/pkg': '0.13.1' });
  const writes = planDerivedWrites('/workspace', [plugin, library], central, locks);
  assert.deepEqual(writes, [
    { path: 'cluster/plugin/pkg/package.json', description: 'version', from: '0.13.0', to: '0.13.1' },
    { path: 'cluster/package-lock.json', description: 'plugin/pkg version', from: '0.13.0', to: '0.13.1' },
  ]);
  // The library agrees everywhere, so a plan for it alone is empty and says so.
  assert.deepEqual(planDerivedWrites('/workspace', [library], central, locks), []);

  const text = formatPlan({ transitions: [{ key: './cluster/plugin/pkg', from: '0.13.0', to: '0.13.1' }], writes }, [
    plugin,
  ]);
  assert.equal(
    text,
    [
      'central edit',
      '  @scope/plugin  0.13.0 → 0.13.1',
      'would reconcile',
      '  cluster/plugin/pkg/package.json  version 0.13.0 → 0.13.1',
      '  cluster/package-lock.json  plugin/pkg version 0.13.0 → 0.13.1',
    ].join('\n'),
  );
  assert.equal(
    formatPlan({ transitions: [], writes: [] }, []),
    'no central edit\nnothing to reconcile: derived files already agree',
  );
});

test('the plan rewrites a stale generated version file between package.json and the lockfiles', () => {
  const library = loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true },
    { name: '@scope/library', version: '1.0.0' },
  );
  const file: GeneratedVersionFile = {
    packageKey: './library/pkg',
    path: 'src/Version.sol',
    pattern: /VERSION = "([^"]*)";/,
    regenerate: '`npm run generate:version`',
  };
  const locks: InstallationLock[] = [
    { rootKey: '.', rootDirectory: '/workspace', entries: { 'library/pkg': { version: '1.0.0' } } },
  ];
  const central = versions({ './library/pkg': '1.0.1' });
  assert.deepEqual(planDerivedWrites('/workspace', [library], central, locks, [{ file, version: '1.0.0-1' }]), [
    { path: 'library/pkg/package.json', description: 'version', from: '1.0.0', to: '1.0.1' },
    {
      path: 'library/pkg/src/Version.sol',
      description: 'generated version',
      from: '1.0.0-1',
      to: '1.0.1',
      pattern: file.pattern,
    },
    { path: 'package-lock.json', description: 'library/pkg version', from: '1.0.0', to: '1.0.1' },
  ]);
  // Already agreeing: nothing to write for it.
  assert.deepEqual(planDerivedWrites('/workspace', [library], central, [], [{ file, version: '1.0.1' }]).length, 1);
  // Unreadable: refused at plan time, before anything is written.
  assert.throws(
    () => planDerivedWrites('/workspace', [library], central, [], [{ file, version: undefined }]),
    /embeds no version matching .* run `npm run generate:version`/,
  );
});

test('the plan edits stale consumer lockfile pins in place, once per versioned node', () => {
  const library = loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true },
    { name: '@scope/library', version: '1.0.1' },
  );
  const pin = (overrides: Partial<ConsumerLockPin>): ConsumerLockPin => ({
    consumerKey: './library/test-consumer/esm',
    lockKey: './library/test-consumer/esm/package-lock.json',
    nodeKey: 'node_modules/@scope/library',
    label: 'node_modules/@scope/library',
    name: '@scope/library',
    versionNodeKey: 'node_modules/@scope/library',
    version: '1.0.0',
    link: false,
    payload: { key: './library/pkg', name: '@scope/library', version: '1.0.1', directory: '/workspace/library/pkg' },
    ...overrides,
  });
  const central = versions({ './library/pkg': '1.0.1' });
  const write = {
    path: 'library/test-consumer/esm/package-lock.json',
    description: 'node_modules/@scope/library version',
    from: '1.0.0',
    to: '1.0.1',
    lockNode: 'node_modules/@scope/library',
  };
  assert.deepEqual(planDerivedWrites('/workspace', [library], central, [], [], [pin({}), pin({})]), [write]);
  assert.deepEqual(planDerivedWrites('/workspace', [library], central, [], [], [pin({ version: '1.0.1' })]), []);
  assert.deepEqual(
    planDerivedWrites('/workspace', [library], central, [], [], [pin({ link: true, version: undefined })]),
    [],
  );
  assert.throws(
    () => planDerivedWrites('/workspace', [library], central, [], [], [pin({ version: undefined })]),
    /records no version .*test-consumer-regenerate-package-lock/,
  );
});

test('an injected git runner is honored, so the classifier is testable without a repository', () => {
  const git: GitRunner = (args) => (args[0] === 'rev-parse' ? 'sdk/\n' : ' M sdk/versions.json\n');
  assert.deepEqual(classifyWorktree('/anywhere', git), { kind: 'central-edit' });
});

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const SOURCE_MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));

/** A git repository holding what version apply reads, copied from the real tree and committed: a clean worktree. */
function committedVersioningTree(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-apply-'));
  const copy = (relPath: string) => {
    const source = join(SOURCE_WORKSPACE, relPath);
    if (!existsSync(source)) return;
    mkdirSync(dirname(join(workspace, relPath)), { recursive: true });
    cpSync(source, join(workspace, relPath), { recursive: true });
  };
  for (const file of ['npm-manifest.json', 'versions.json', HH_V2_CONSTANTS_FILE]) copy(file);
  for (const [key, entry] of Object.entries(SOURCE_MANIFEST.packages)) {
    const folder = key === '.' ? '' : key.slice(2);
    for (const file of ['package.json', 'package-lock.json']) copy(join(folder, file));
    for (const element of entry.generated ?? []) copy(join(folder, element.relPath.slice(2)));
  }
  gitIn(workspace, 'init', '--quiet');
  gitIn(workspace, 'add', '-A');
  gitIn(workspace, 'commit', '--quiet', '-m', 'base');
  return workspace;
}

const gitIn = (workspace: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: workspace, encoding: 'utf8' });

function setCentral(workspace: string, key: string, version: string): void {
  const file = join(workspace, 'versions.json');
  const value = JSON.parse(readFileSync(file, 'utf8')) as { packages: Record<string, string> };
  value.packages[key] = version;
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

test('VERSR-02: version apply refuses to change a package of a previous generation (VERSI-06)', () => {
  const workspace = committedVersioningTree();
  try {
    setCentral(workspace, './host-contracts-cleartext/v13/pkg', '0.13.2');
    assert.throws(
      () => planVersionApply(workspace, SOURCE_MANIFEST),
      /\.\/host-contracts-cleartext\/v13\/pkg is in \.\/host-contracts-cleartext\/v13, a previous generation: set its versions\.json value to its package\.json version, 0\.13\.1/,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-04: version apply refuses a central version below a release, --allow-downgrade or not (VERSI-07)', () => {
  const workspace = committedVersioningTree();
  try {
    const plugin = './hardhat/v3/plugin/pkg';
    const pluginJson = join(workspace, 'hardhat', 'v3', 'plugin', 'pkg', 'package.json');
    const pkg = JSON.parse(readFileSync(pluginJson, 'utf8')) as Record<string, unknown>;
    writeFileSync(pluginJson, `${JSON.stringify({ ...pkg, version: '0.14.3' }, null, 2)}\n`);
    setCentral(workspace, plugin, '0.14.3');
    gitIn(workspace, 'commit', '--quiet', '-am', 'release');
    gitIn(workspace, 'tag', 'v0.14.3');

    setCentral(workspace, plugin, '0.14.2');
    assert.throws(
      () => planVersionApply(workspace, SOURCE_MANIFEST, true),
      /\.\/hardhat\/v3\/plugin\/pkg at 0\.14\.2 is below its release 0\.14\.3; --allow-downgrade does not lift this \(VERSR-04\)/,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02: version apply never writes inside a previous generation, even on a clean tree (VERSI-08)', () => {
  const workspace = committedVersioningTree();
  try {
    setCentral(workspace, './host-contracts-cleartext/v13/pkg', '0.13.2');
    gitIn(workspace, 'commit', '--quiet', '-am', 'a differing value, committed');
    const plan = planVersionApply(workspace, SOURCE_MANIFEST);
    assert.deepEqual(
      plan.writes.filter((write) => write.path.startsWith('host-contracts-cleartext/v13/')).map((write) => write.path),
      [],
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02: version apply accepts setting a previous generation back to its package.json version (VERSI-08)', () => {
  const workspace = committedVersioningTree();
  try {
    setCentral(workspace, './host-contracts-cleartext/v13/pkg', '0.13.2');
    gitIn(workspace, 'commit', '--quiet', '-am', 'a differing value, committed');
    setCentral(workspace, './host-contracts-cleartext/v13/pkg', '0.13.1');
    const plan = planVersionApply(workspace, SOURCE_MANIFEST);
    assert.deepEqual(plan.transitions, [{ key: './host-contracts-cleartext/v13/pkg', from: '0.13.2', to: '0.13.1' }]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-04: version apply refuses a committed central version below a release too (VERSI-09)', () => {
  const workspace = committedVersioningTree();
  try {
    const plugin = './hardhat/v3/plugin/pkg';
    const pluginJson = join(workspace, 'hardhat', 'v3', 'plugin', 'pkg', 'package.json');
    const pkg = JSON.parse(readFileSync(pluginJson, 'utf8')) as Record<string, unknown>;
    writeFileSync(pluginJson, `${JSON.stringify({ ...pkg, version: '0.14.3' }, null, 2)}\n`);
    setCentral(workspace, plugin, '0.14.3');
    gitIn(workspace, 'commit', '--quiet', '-am', 'release');
    gitIn(workspace, 'tag', 'v0.14.3');

    setCentral(workspace, plugin, '0.14.2');
    gitIn(workspace, 'commit', '--quiet', '-am', 'a value below the release, committed');
    assert.throws(
      () => planVersionApply(workspace, SOURCE_MANIFEST),
      /\.\/hardhat\/v3\/plugin\/pkg at 0\.14\.2 is below its release 0\.14\.3/,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('version apply --help states its worktree condition (VERSI-10)', () => {
  const help = execFileSync(
    process.execPath,
    ['--no-warnings', join(import.meta.dirname, '..', 'fhevm-npm.ts'), 'version', 'apply', '--help'],
    { encoding: 'utf8' },
  ).replace(/\s+/g, ' ');
  assert.match(
    help,
    /Runs, --dry-run included, only when the one change under the workspace root is an unstaged versions\.json, or on a clean tree\./,
  );
});

test('VERSR-04: without the tags, version apply says it judged no central version against the releases (VERSI-12)', () => {
  const workspace = committedVersioningTree();
  try {
    setCentral(workspace, './hardhat/v3/plugin/pkg', '0.14.3');
    const plan = planVersionApply(workspace, SOURCE_MANIFEST);
    assert.deepEqual(plan.notes, [
      'the repository holds no v* tag, so no central version was judged against its releases (VERSR-04): run ' +
        '`check --rule VERSR-04` where the tags are fetched',
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});
