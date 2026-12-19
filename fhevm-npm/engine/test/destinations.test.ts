import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  type DestinationInspection,
  type DestinationSources,
  type ReleaseRef,
  inspectExists,
  inspectGit,
  inspectNpm,
  inspectSoldeer,
} from '../base/checks/destinations.ts';
import {
  type DestinationReaders,
  type FetchedRepository,
  type FileSet,
  type NpmVersion,
  type SoldeerRevision,
  parseLsRemote,
  sha512Integrity,
} from '../base/destinations.ts';
import { loadNpmManifest } from '../manifest.ts';

// DISTR-08 to DISTR-11: the network checks of the destinations. The offline suite never reaches the network: every
// reader and every render is injected. Each mutant breaks one destination and names the sub-rule it must hit.

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
const FORGE = './foundry/forge-fhevm-std/pkg';
const NAME = '@fhevm/forge';
const PROJECT = '@fhevm-forge';
const REPOSITORY = 'https://github.com/zama-ai/fhevm-forge';

// The releases this repository holds: 0.13.1 lies on another line than this branch's (0.14), so no check asks for it.
const RELEASES: readonly ReleaseRef[] = [
  { version: '0.13.1', tag: 'v0.13.1' },
  { version: '0.14.0', tag: 'v0.14.0' },
  { version: '0.14.1', tag: 'v0.14.1' },
];
const RENDERS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'v0.13.1': { 'package.json': '{"version":"0.13.1"}\n', 'src/A.sol': 'contract A {}\n' },
  'v0.14.0': { 'package.json': '{"version":"0.14.0"}\n', 'src/A.sol': 'contract A {}\n' },
  'v0.14.1': { 'package.json': '{"version":"0.14.1"}\n', 'src/A.sol': 'contract A { uint x; }\n' },
};

function fileSet(files: Readonly<Record<string, string>>): FileSet {
  return new Map(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)]));
}

function withScratch<T>(use: (scratch: string) => T): T {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-destinations-test-'));
  try {
    return use(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function writeFiles(root: string, files: Readonly<Record<string, string>>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

function tarball(files: Readonly<Record<string, string>>): Buffer {
  return withScratch((scratch) => {
    writeFiles(join(scratch, 'package'), files);
    execFileSync('tar', ['-czf', join(scratch, 'npm.tgz'), '-C', scratch, 'package']);
    return readFileSync(join(scratch, 'npm.tgz'));
  });
}

function zip(files: Readonly<Record<string, string>>): Buffer {
  return withScratch((scratch) => {
    mkdirSync(join(scratch, 'files'));
    writeFiles(join(scratch, 'files'), Object.keys(files).length === 0 ? { '.keep': '' } : files);
    execFileSync('zip', ['-qr', join(scratch, 'soldeer.zip'), '.'], { cwd: join(scratch, 'files') });
    return readFileSync(join(scratch, 'soldeer.zip'));
  });
}

/** A destination world: what npm, Soldeer and GitHub serve. Each test starts from the right one and breaks a part. */
type World = {
  npm: Map<string, { files: Record<string, string>; integrity?: string }> | 'absent' | 'error';
  soldeer: { version: string; files: Record<string, string>; deleted?: boolean }[] | 'absent' | 'error';
  gitReadable: boolean | 'error';
  mirror?: string;
  /** npm's paths that the commit ignores: build output. */
  ignored?: readonly string[];
};

function rightWorld(): World {
  return {
    npm: new Map(
      RELEASES.map((release) => [release.version, { files: { ...RENDERS[release.tag] } }] as const).map(
        ([version, served]) => [version, served],
      ),
    ),
    soldeer: [{ version: '0.14.1', files: { ...RENDERS['v0.14.1'] } }],
    gitReadable: true,
  };
}

function readersOf(world: World): DestinationReaders {
  const blobs = new Map<string, Buffer>();
  return {
    async npmVersions(name) {
      if (world.npm === 'error') throw new Error('npmjs.com: HTTP 503');
      if (world.npm === 'absent') return { kind: 'absent', why: `npmjs.com does not know ${name}` };
      const versions = new Map<string, NpmVersion>();
      for (const [version, served] of world.npm) {
        const bytes = tarball(served.files);
        const url = `npm:${version}`;
        blobs.set(url, bytes);
        versions.set(version, { tarball: url, integrity: served.integrity ?? sha512Integrity(bytes) });
      }
      return { kind: 'found', value: versions };
    },
    async download(url) {
      const bytes = blobs.get(url);
      if (bytes === undefined) throw new Error(`no ${url}`);
      return bytes;
    },
    async soldeerRevisions(project) {
      if (world.soldeer === 'error') throw new Error('soldeer.xyz: HTTP 502');
      if (world.soldeer === 'absent')
        return { kind: 'absent', why: `soldeer.xyz does not know the project ${project}` };
      return {
        kind: 'found',
        value: world.soldeer.map((revision): SoldeerRevision => {
          const url = `soldeer:${revision.version}`;
          blobs.set(url, zip(revision.files));
          return { version: revision.version, url, deleted: revision.deleted === true };
        }),
      };
    },
    async gitRefs(repository) {
      if (world.gitReadable === 'error') throw new Error('git ls-remote: network unreachable');
      return world.gitReadable
        ? { kind: 'found', value: new Map([['refs/heads/main', 'x']]) }
        : { kind: 'absent', why: `${repository} cannot be read without credentials` };
    },
    async fetchRepository() {
      if (world.mirror === undefined) throw new Error('no mirror in this world');
      const directory = world.mirror;
      const git = (args: readonly string[]): string =>
        execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const refs = parseLsRemote(git(['show-ref', '--dereference']).replace(/^(\S+) (\S+)$/gm, '$1\t$2'));
      return { git, refs, dispose: () => undefined } satisfies FetchedRepository;
    },
  };
}

/** The trees of the fake mirror's releases, by tag: the `tree` render of each. */
const TREES = new Map<string, string>();

function sourcesOf(world: World): DestinationSources {
  return {
    releases: () => RELEASES,
    npmRender: (_key, tag) => ({
      files: fileSet(RENDERS[tag] ?? {}),
      ignored: new Set(world.ignored ?? []),
    }),
    tracked: (_key, tag) => fileSet(RENDERS[tag] ?? {}),
    tree: (_key, tag) => {
      const tree = TREES.get(tag);
      if (tree === undefined) throw new Error(`no tree for ${tag}`);
      return tree;
    },
    packageName: () => NAME,
  };
}

function lines(result: DestinationInspection): readonly string[] {
  return result.violations.map((violation) => violation.message);
}

function hits(result: DestinationInspection, subRule: string, fragment: string): void {
  assert.ok(
    result.violations.some((violation) => violation.subRule === subRule && violation.message.includes(fragment)),
    JSON.stringify(result, undefined, 2),
  );
}

const OPTIONS = (world: World) => ({
  keys: [FORGE],
  readers: readersOf(world),
  sources: sourcesOf(world),
  workflows: false,
});

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-08
// ---------------------------------------------------------------------------------------------------------------------

test('DISTR-08 holds when every destination of forge-fhevm-std answers', async () => {
  const result = await inspectExists(WORKSPACE_ROOT, MANIFEST, OPTIONS(rightWorld()));
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.equal(result.checked.length, 3);
});

test('DISTR-08.1, 08.2, 08.3: a destination that does not exist is a finding', async () => {
  const world = { ...rightWorld(), gitReadable: false, npm: 'absent', soldeer: 'absent' } satisfies World;
  const result = await inspectExists(WORKSPACE_ROOT, MANIFEST, OPTIONS(world));
  hits(result, 'DISTR-08.1', 'cannot be read without credentials');
  hits(result, 'DISTR-08.2', `npmjs.com does not know ${NAME}`);
  hits(result, 'DISTR-08.3', `soldeer.xyz does not know the project ${PROJECT}`);
});

test('DISTR-08: an unreachable destination is not decided, never passed', async () => {
  const world = { ...rightWorld(), gitReadable: 'error', npm: 'error', soldeer: 'error' } satisfies World;
  const result = await inspectExists(WORKSPACE_ROOT, MANIFEST, OPTIONS(world));
  assert.deepEqual(lines(result), []);
  assert.equal(result.undecided.length, 3);
  assert.deepEqual(result.checked, []);
});

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-09
// ---------------------------------------------------------------------------------------------------------------------

test('DISTR-09 holds when npm serves each release of the 0.14 line from npm.since, equal to its render', async () => {
  const result = await inspectNpm(WORKSPACE_ROOT, MANIFEST, OPTIONS(rightWorld()));
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.checked, [
    `${FORGE}: npm ${NAME}@0.14.0 equals its render`,
    `${FORGE}: npm ${NAME}@0.14.1 equals its render`,
  ]);
});

test('DISTR-09.1: a release npm does not serve is a finding', async () => {
  const world = rightWorld();
  (world.npm as Map<string, unknown>).delete('0.14.1');
  hits(await inspectNpm(WORKSPACE_ROOT, MANIFEST, OPTIONS(world)), 'DISTR-09.1', `does not serve ${NAME}@0.14.1`);
});

test('DISTR-09.2: a tarball that does not match its integrity is a finding', async () => {
  const world = rightWorld();
  const served = (world.npm as Map<string, { files: Record<string, string>; integrity?: string }>).get('0.14.0');
  if (served !== undefined) served.integrity = 'sha512-AAAA';
  hits(
    await inspectNpm(WORKSPACE_ROOT, MANIFEST, OPTIONS(world)),
    'DISTR-09.2',
    'does not match its recorded integrity',
  );
});

test('DISTR-09.2: a file whose bytes differ, a file missing, a file the render lacks: each a finding', async () => {
  const world = rightWorld();
  const npm = world.npm as Map<string, { files: Record<string, string> }>;
  npm.set('0.14.0', { files: { 'package.json': '{"version":"0.14.0"}\n', 'src/A.sol': 'contract Changed {}\n' } });
  npm.set('0.14.1', { files: { 'package.json': '{"version":"0.14.1"}\n', 'stray.txt': 'x\n' } });
  const result = await inspectNpm(WORKSPACE_ROOT, MANIFEST, OPTIONS(world));
  hits(result, 'DISTR-09.2', `npm ${NAME}@0.14.0: src/A.sol differs from its render`);
  hits(result, 'DISTR-09.2', `npm ${NAME}@0.14.1 lacks src/A.sol`);
  hits(result, 'DISTR-09.2', `npm ${NAME}@0.14.1 holds stray.txt, which its render does not`);
});

test('DISTR-09.2: build output the commit ignores is not decided, and the release is not said equal', async () => {
  const world = { ...rightWorld(), ignored: ['_esm/index.js'] };
  const npm = world.npm as Map<string, { files: Record<string, string> }>;
  npm.set('0.14.1', { files: { ...RENDERS['v0.14.1'], '_esm/index.js': 'export {};\n' } });
  const result = await inspectNpm(WORKSPACE_ROOT, MANIFEST, OPTIONS(world));
  assert.deepEqual(lines(result), []);
  assert.match(result.undecided[0] ?? '', /1 file\(s\) of build output .*_esm\/index\.js/);
  assert.ok(!result.checked.some((line) => line.includes('0.14.1')), result.checked.join('\n'));
});

test('DISTR-09: --release names one release; one outside the line is not decided', async () => {
  const one = await inspectNpm(WORKSPACE_ROOT, MANIFEST, { ...OPTIONS(rightWorld()), release: '0.14.1' });
  assert.deepEqual(one.checked, [`${FORGE}: npm ${NAME}@0.14.1 equals its render`]);
  const outside = await inspectNpm(WORKSPACE_ROOT, MANIFEST, { ...OPTIONS(rightWorld()), release: '0.13.1' });
  assert.match(outside.undecided[0] ?? '', /0\.13\.1 is not a release of the line 0\.14/);
});

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-10
// ---------------------------------------------------------------------------------------------------------------------

test('DISTR-10 holds when Soldeer serves each release from soldeer.since, equal to its render, and npm too', async () => {
  const result = await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS(rightWorld()));
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.checked, [`${FORGE}: soldeer ${PROJECT}~0.14.1 equals its render`]);
});

test('DISTR-10.1: a missing project, a missing release, a prerelease: each a finding', async () => {
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS({ ...rightWorld(), soldeer: 'absent' })),
    'DISTR-10.1',
    `does not know the project ${PROJECT}`,
  );
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS({ ...rightWorld(), soldeer: [] })),
    'DISTR-10.1',
    `does not serve ${PROJECT}~0.14.1`,
  );
  const prerelease = rightWorld();
  (prerelease.soldeer as { version: string; files: Record<string, string> }[]).push({ version: '0.14.2-1', files: {} });
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS(prerelease)),
    'DISTR-10.1',
    `serves the prerelease ${PROJECT}~0.14.2-1`,
  );
});

test('DISTR-10.2: a zip with other bytes is a finding; a deleted revision does not count as served', async () => {
  const other = rightWorld();
  other.soldeer = [{ version: '0.14.1', files: { ...RENDERS['v0.14.1'], 'src/A.sol': 'contract B {}\n' } }];
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS(other)),
    'DISTR-10.2',
    'src/A.sol differs from its render',
  );
  const deleted = rightWorld();
  deleted.soldeer = [{ version: '0.14.1', files: { ...RENDERS['v0.14.1'] }, deleted: true }];
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS(deleted)),
    'DISTR-10.1',
    `does not serve ${PROJECT}~0.14.1`,
  );
});

test('DISTR-10.3: a release Soldeer serves and npm does not is a finding', async () => {
  const world = rightWorld();
  (world.npm as Map<string, unknown>).delete('0.14.1');
  hits(
    await inspectSoldeer(WORKSPACE_ROOT, MANIFEST, OPTIONS(world)),
    'DISTR-10.3',
    `npmjs.com does not serve ${NAME}@0.14.1`,
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-11, on a mirror built here: main's empty first commit, then v0.14.0 and v0.14.1 on release/0.14.x, main at
// v0.14.1.
// ---------------------------------------------------------------------------------------------------------------------

type MirrorEdit = (git: (...args: string[]) => string, commits: Readonly<Record<string, string>>) => void;

function withMirror<T>(edit: MirrorEdit | undefined, use: (directory: string) => Promise<T>): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), 'fhevm-npm-mirror-test-'));
  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: directory,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 't',
        GIT_AUTHOR_EMAIL: 't@t',
        GIT_COMMITTER_NAME: 't',
        GIT_COMMITTER_EMAIL: 't@t',
        GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z',
        GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z',
      },
    }).trim();
  git('init', '-q', '--bare');
  const treeOf = (files: Readonly<Record<string, string>>): string =>
    withScratch((scratch) => {
      writeFiles(scratch, files);
      const index = join(scratch, '.index');
      const env = { ...process.env, GIT_INDEX_FILE: index, GIT_WORK_TREE: scratch, GIT_DIR: directory };
      execFileSync('git', ['add', '-A', '.'], { cwd: scratch, env });
      return execFileSync('git', ['write-tree'], { cwd: scratch, env, encoding: 'utf8' }).trim();
    });
  for (const [tag, files] of Object.entries(RENDERS)) TREES.set(tag, treeOf(files));
  const empty = git('commit-tree', '4b825dc642cb6eb9a060e54bf8d69288fbee4904', '-m', 'main');
  const m0 = git('commit-tree', TREES.get('v0.14.0') ?? '', '-m', '@fhevm/forge 0.14.0');
  const m1 = git('commit-tree', TREES.get('v0.14.1') ?? '', '-p', m0, '-m', '@fhevm/forge 0.14.1');
  git('update-ref', 'refs/heads/release/0.14.x', m1);
  git('update-ref', 'refs/heads/main', m1);
  git('tag', 'v0.14.0', m0);
  git('tag', 'v0.14.1', m1);
  edit?.(git, { empty, m0, m1 });
  return use(directory).finally(() => rmSync(directory, { recursive: true, force: true }));
}

function inspectMirror(edit?: MirrorEdit, world: World = rightWorld()): Promise<DestinationInspection> {
  return withMirror(edit, (mirror) => inspectGit(WORKSPACE_ROOT, MANIFEST, OPTIONS({ ...world, mirror })));
}

test('DISTR-11 holds on a mirror with each release tagged on its line, main at the highest, only mirror commits', async () => {
  let commits: Readonly<Record<string, string>> = {};
  const result = await inspectMirror((_git, c) => {
    commits = c;
  });
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  // DISTD-16: -v marks each commit on an owned ref.
  assert.deepEqual(
    [...result.checked].sort(),
    [
      `${FORGE}: ${REPOSITORY} holds 2 release(s) on its layout, only mirror commits`,
      `${FORGE}: ${commits['m0'] ?? ''} mirror commit of v0.14.0`,
      `${FORGE}: ${commits['m1'] ?? ''} mirror commit of v0.14.1`,
    ].sort(),
  );
});

test('DISTR-11.1: a missing tag, a prerelease tag: each a finding', async () => {
  hits(await inspectMirror((git) => git('tag', '-d', 'v0.14.1')), 'DISTR-11.1', 'has no tag v0.14.1');
  hits(await inspectMirror((git, c) => git('tag', 'v0.14.2-1', c.m1 ?? '')), 'DISTR-11.1', 'prerelease tag v0.14.2-1');
});

test('DISTR-11.2: a tag off its line, a tag on other files: each a finding', async () => {
  hits(
    await inspectMirror((git, c) => git('update-ref', 'refs/heads/release/0.14.x', c.m0 ?? '')),
    'DISTR-11.2',
    'the tag v0.14.1',
  );
  hits(
    await inspectMirror((git, c) => {
      const other = git('commit-tree', TREES.get('v0.13.1') ?? '', '-p', c.m0 ?? '', '-m', 'other');
      git('tag', '-f', 'v0.14.1', other);
    }),
    'DISTR-11.2',
    'does not hold exactly the render of v0.14.1',
  );
});

test('DISTR-11.4: under lines, main short of the highest release is a finding', async () => {
  hits(
    await inspectMirror((git, c) => git('update-ref', 'refs/heads/main', c.empty ?? '')),
    'DISTR-11.4',
    'is not at the highest release v0.14.1',
  );
});

test('DISTR-11.5: a foreign commit on an owned ref, a release written twice: each a finding', async () => {
  hits(
    await inspectMirror((git, c) => {
      const foreign = git('commit-tree', TREES.get('v0.13.1') ?? '', '-p', c.m1 ?? '', '-m', 'a hand edit');
      git('update-ref', 'refs/heads/release/0.14.x', foreign);
    }),
    'DISTR-11.5',
    '("a hand edit") on an owned ref is not mirror: neither a mirror commit nor a merge of mirror-<tag>',
  );
  hits(
    await inspectMirror((git, c) => {
      const again = git('commit-tree', TREES.get('v0.14.1') ?? '', '-p', c.m1 ?? '', '-m', '@fhevm/forge 0.14.1');
      git('update-ref', 'refs/heads/release/0.14.x', again);
    }),
    'DISTR-11.5',
    'v0.14.1 is written twice',
  );
});

test('DISTR-11.5: the merge commit of a mirror-<tag> pull request is a mirror write', async () => {
  const result = await inspectMirror((git, c) => {
    const merge = git(
      'commit-tree',
      TREES.get('v0.14.1') ?? '',
      '-p',
      c.m0 ?? '',
      '-p',
      c.m1 ?? '',
      '-m',
      'Merge pull request #3 from zama-ai/mirror-v0.14.1',
    );
    git('update-ref', 'refs/heads/release/0.14.x', merge);
    git('update-ref', 'refs/heads/main', merge);
    git('tag', '-f', 'v0.14.1', merge);
  });
  assert.deepEqual(lines(result), []);
  assert.ok(
    result.checked.some((line) => /^\S+: [0-9a-f]{40} not mirror: the merge of mirror-<tag>$/.test(line)),
    result.checked.join('\n'),
  );
});

test('DISTR-11.6: a release the mirror holds and npm does not is a finding', async () => {
  const world = rightWorld();
  (world.npm as Map<string, unknown>).delete('0.14.0');
  hits(await inspectMirror(undefined, world), 'DISTR-11.6', `npmjs.com does not serve ${NAME}@0.14.0`);
});

test('DISTR-11: a mirror that cannot be fetched is not decided; a two-way destination is left to DISTR-12', async () => {
  const unfetched = await inspectGit(WORKSPACE_ROOT, MANIFEST, OPTIONS(rightWorld()));
  assert.match(unfetched.undecided[0] ?? '', /cannot be fetched/);
  assert.deepEqual(unfetched.checked, []);
  assert.deepEqual(
    unfetched.undecided.filter((line) => line.includes('fhevm-hardhat-template')),
    [],
  );
  const template = await inspectGit(WORKSPACE_ROOT, MANIFEST, {
    ...OPTIONS(rightWorld()),
    keys: ['./hardhat/v3/fhevm-hardhat-template/pkg'],
  });
  assert.deepEqual(template.undecided, [
    './hardhat/v3/fhevm-hardhat-template/pkg: a two-way destination: check distribution git-sync (DISTR-12)',
  ]);
});

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-09.2 with --render: the release workflow's comparison, after publish, with the tarball its build packed.
// ---------------------------------------------------------------------------------------------------------------------

function withRender<T>(files: Readonly<Record<string, string>>, use: (path: string) => Promise<T>): Promise<T> {
  const directory = mkdtempSync(join(tmpdir(), 'fhevm-npm-render-test-'));
  writeFileSync(join(directory, 'built.tgz'), tarball(files));
  return use(join(directory, 'built.tgz')).finally(() => rmSync(directory, { recursive: true, force: true }));
}

const BUILT = { 'package.json': '{"version":"0.14.2"}\n', '_esm/index.js': 'export {};\n' };

test('DISTR-09.2 --render: a version not tagged yet, whose npm tarball equals the build pack, holds', async () => {
  const world = rightWorld();
  (world.npm as Map<string, { files: Record<string, string> }>).set('0.14.2', { files: { ...BUILT } });
  const result = await withRender(BUILT, (render) =>
    inspectNpm(WORKSPACE_ROOT, MANIFEST, { ...OPTIONS(world), release: '0.14.2', render }),
  );
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.deepEqual(result.checked, [`${FORGE}: npm ${NAME}@0.14.2 equals its render`]);
});

test('DISTR-09.2 --render: npm bytes other than the build pack are a finding; build output is decided now', async () => {
  const world = rightWorld();
  (world.npm as Map<string, { files: Record<string, string> }>).set('0.14.2', {
    files: { ...BUILT, '_esm/index.js': 'export const x = 1;\n' },
  });
  const result = await withRender(BUILT, (render) =>
    inspectNpm(WORKSPACE_ROOT, MANIFEST, { ...OPTIONS(world), release: '0.14.2', render }),
  );
  hits(result, 'DISTR-09.2', `npm ${NAME}@0.14.2: _esm/index.js differs from its render`);
});

test('DISTR-09.2 --render: a version off the line or below since is not decided', async () => {
  const result = await withRender(BUILT, (render) =>
    inspectNpm(WORKSPACE_ROOT, MANIFEST, { ...OPTIONS(rightWorld()), release: '0.13.9', render }),
  );
  assert.match(result.undecided[0] ?? '', /--render needs --release X\.Y\.Z on the line 0\.14/);
});
