import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { mock } from 'node:test';
import type { DestinationInspection } from '../base/checks/destinations.ts';
import { type MirrorIo, type MirrorOptions, type MirrorStep, githubSlug, runMirror } from '../base/mirror.ts';
import type { NpmManifest } from '../manifest.ts';

// The mirroring engine (MODEL 10, DISTR-11 writer), offline: a source repository with tagged releases, a local bare
// repository as the mirror (--remote), and gh, npm and the consumer test faked. Nothing reaches the network.

const KEY = './pkg';
const MIRROR = 'test-owner/test-mirror';
/** The README markers the consumer test reads: the quickstart, and the foundry.toml of a forge install. */
const MARKERS = {
  all: '<!-- consumer-test: src/Counter.sol -->\n<!-- consumer-test-forge: foundry.toml -->',
  quickstart: '<!-- consumer-test: src/Counter.sol -->',
  none: '',
} as const;

type World = {
  readonly root: string;
  readonly source: string;
  readonly origin: string;
  readonly mirror: string;
  readonly manifest: NpmManifest;
  readonly printed: string[];
  readonly gh: string[][];
  readonly tests: string[];
  npm: DestinationInspection;
  releases: Map<string, { draft: boolean; target: string }>;
};

function git(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } }).trim();
}

function manifestOf(kind: 'tree' | 'rendered' = 'tree', since = '0.14.0'): NpmManifest {
  return {
    generations: { lib: { current: './lib/v14' } },
    packages: {
      [KEY]: {
        distribution: {
          npm: { release: 'here', since },
          git: {
            // Another repository than --mirror: the gh steps refuse the entry's own with --remote.
            repository: 'https://github.com/test-owner/entry-mirror',
            content: { kind },
            history: { layout: 'lines', since },
            sync: { mode: 'one-way' },
          },
        },
      },
    },
  } as unknown as NpmManifest;
}

/** Commits pkg/ at `version` and tags it, with fixed identities and dates so that builds are reproducible. */
function release(source: string, version: string, index: number, markers: keyof typeof MARKERS = 'all'): void {
  mkdirSync(join(source, 'pkg', 'src'), { recursive: true });
  writeFileSync(
    join(source, 'pkg', 'package.json'),
    `${JSON.stringify({
      name: '@test/pkg',
      version,
      repository: { type: 'git', url: 'git+https://github.com/test-owner/source.git', directory: 'pkg' },
    })}\n`,
  );
  writeFileSync(join(source, 'pkg', 'README.md'), `# pkg\n\n${MARKERS[markers]}\n`);
  writeFileSync(join(source, 'pkg', 'src', 'A.sol'), `contract A { uint v${String(index)}; }\n`);
  const date = `2026-0${String(index + 1)}-01T12:00:00+02:00`;
  git(source, ['add', '-A']);
  git(source, ['commit', '-q', '-m', `release ${version}`], {
    GIT_AUTHOR_NAME: 'Author',
    GIT_AUTHOR_EMAIL: 'author@example.com',
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: 'Merger',
    GIT_COMMITTER_EMAIL: 'merger@example.com',
    GIT_COMMITTER_DATE: date,
  });
  git(source, ['tag', `v${version}`]);
}

function makeWorld(versions: readonly string[] = ['0.14.0', '0.14.1'], manifest = manifestOf()): World {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-mirror-test-'));
  const source = join(root, 'source');
  const origin = join(root, 'origin.git');
  const mirror = join(root, 'mirror.git');
  mkdirSync(source);
  git(source, ['init', '-q', '-b', 'main']);
  git(source, ['config', 'user.name', 'Test']);
  git(source, ['config', 'user.email', 'test@example.com']);
  versions.forEach((version, index) => {
    release(source, version, index);
  });
  git(root, ['init', '-q', '--bare', origin]);
  git(root, ['init', '-q', '--bare', mirror]);
  git(source, ['remote', 'add', 'origin', origin]);
  if (versions.length > 0) git(source, ['push', '-q', 'origin', '--tags']);
  return {
    root,
    source,
    origin,
    mirror,
    manifest,
    printed: [],
    gh: [],
    tests: [],
    npm: { checked: [KEY], violations: [], undecided: [] },
    releases: new Map(),
  };
}

function ioOf(world: World): MirrorIo {
  return {
    run(command, args, options) {
      if (command === 'gh') return fakeGh(world, args);
      const result = spawnSync(command, args, {
        cwd: options.cwd,
        env: { ...process.env, ...options.env },
        encoding: 'utf8',
      });
      return { status: result.status, stdout: result.stdout, stderr: result.stderr };
    },
    onPath: () => true,
    consumerTest: (from, commit, backfill) => {
      world.tests.push(`${from}@${commit}${backfill === undefined ? '' : ` backfill ${backfill}`}`);
      return { exitCode: 0, lines: [] };
    },
    npmCheck: () => Promise.resolve(world.npm),
    token: undefined,
    print: (line) => world.printed.push(line),
  };
}

/** gh on the fake mirror: releases are kept in the world; publishing one creates its tag in the bare mirror. */
function fakeGh(world: World, args: readonly string[]): { status: number; stdout: string; stderr: string } {
  world.gh.push([...args]);
  const [group, action, tag] = args;
  if (group === 'release' && action === 'view') {
    const found = world.releases.get(tag ?? '');
    if (found === undefined) return { status: 1, stdout: '', stderr: 'release not found' };
    return { status: 0, stdout: `${String(found.draft)} ${found.target}\n`, stderr: '' };
  }
  if (group === 'release' && action === 'create') {
    const target = args[args.indexOf('--target') + 1] ?? '';
    world.releases.set(tag ?? '', { draft: true, target });
    return { status: 0, stdout: '', stderr: '' };
  }
  if (group === 'release' && action === 'edit') {
    const found = world.releases.get(tag ?? '');
    if (found === undefined) return { status: 1, stdout: '', stderr: 'release not found' };
    found.draft = false;
    git(world.mirror, ['update-ref', `refs/tags/${tag ?? ''}`, found.target]);
    return { status: 0, stdout: '', stderr: '' };
  }
  return { status: 1, stdout: '', stderr: `unexpected gh ${args.join(' ')}` };
}

const OPTIONS: MirrorOptions = {
  dryRun: false,
  remote: '',
  mirror: MIRROR,
  source: 'origin',
  backfill: false,
  mergePr: false,
};

async function step(
  world: World,
  name: MirrorStep,
  tag: string | undefined,
  options: Partial<MirrorOptions> = {},
): Promise<0 | 1> {
  return runMirror(
    {
      workspaceRoot: world.source,
      manifest: world.manifest,
      step: name,
      key: KEY,
      ...(tag === undefined ? {} : { tag }),
      all: tag === undefined,
      options: { ...OPTIONS, remote: world.mirror, ...options },
    },
    ioOf(world),
  );
}

function refs(repository: string): string {
  return git(repository, ['for-each-ref', '--format=%(refname) %(objectname)']);
}

/** What GitHub does when the PR mirror-<tag> is merged with a merge commit: a commit by GitHub on the line. */
function mergePr(world: World, tag: string, branch: string): string {
  const tip = git(world.mirror, ['rev-parse', `refs/heads/${branch}`]);
  const head = git(world.mirror, ['rev-parse', `refs/heads/mirror-${tag}`]);
  const tree = git(world.mirror, ['rev-parse', `${head}^{tree}`]);
  const merge = git(world.mirror, ['commit-tree', tree, '-p', tip, '-p', head, '-m', `Merge mirror-${tag}`], {
    GIT_AUTHOR_NAME: 'Someone',
    GIT_AUTHOR_EMAIL: 'someone@example.com',
    GIT_COMMITTER_NAME: 'GitHub',
    GIT_COMMITTER_EMAIL: 'noreply@github.com',
  });
  git(world.mirror, ['update-ref', `refs/heads/${branch}`, merge]);
  return merge;
}

/** Mirrors v0.14.0 then v0.14.1 through every step, as a release does; the second through a merged PR. */
async function mirrorTwoReleases(world: World): Promise<void> {
  assert.equal(await step(world, 'main', 'v0.14.0'), 0, world.printed.join('\n'));
  for (const name of ['build', 'test', 'npm', 'push', 'draft-release', 'publish', 'main'] as const) {
    assert.equal(await step(world, name, 'v0.14.0'), 0, `${name}: ${world.printed.join('\n')}`);
  }
  for (const name of ['build', 'push'] as const) {
    assert.equal(await step(world, name, 'v0.14.1'), 0, `${name}: ${world.printed.join('\n')}`);
  }
  mergePr(world, 'v0.14.1', 'release/0.14.x');
  for (const name of ['push', 'draft-release', 'publish', 'main', 'final-check'] as const) {
    assert.equal(await step(world, name, 'v0.14.1'), 0, `${name}: ${world.printed.join('\n')}`);
  }
}

function withWorld(
  name: string,
  body: (world: World) => Promise<void>,
  versions?: readonly string[],
  manifest?: NpmManifest,
): void {
  test(name, async () => {
    const world = makeWorld(versions, manifest);
    try {
      await body(world);
    } finally {
      rmSync(world.root, { recursive: true, force: true });
    }
  });
}

test('githubSlug reads owner/name from the URL forms of a manifest and a package.json', () => {
  assert.equal(githubSlug('https://github.com/zama-ai/fhevm-forge'), 'zama-ai/fhevm-forge');
  assert.equal(githubSlug('git+https://github.com/zama-ai/fhevm-mocks.git'), 'zama-ai/fhevm-mocks');
  assert.equal(githubSlug('https://gitlab.com/zama-ai/fhevm-forge'), undefined);
});

withWorld(
  'two releases go through every step; the line, the tags and main end where a release puts them',
  async (world) => {
    await mirrorTwoReleases(world);
    const mirrorRefs = refs(world.mirror);
    const line = git(world.mirror, ['rev-parse', 'refs/heads/release/0.14.x']);
    assert.match(mirrorRefs, new RegExp(`refs/heads/main ${line}`), 'main moves forward to the highest release');
    assert.match(mirrorRefs, new RegExp(`refs/tags/v0.14.1 ${line}`));
    assert.equal(
      git(world.mirror, ['rev-parse', 'refs/tags/v0.14.0^{tree}']),
      git(world.source, ['rev-parse', 'v0.14.0:pkg']),
    );
    assert.equal(
      git(world.mirror, ['rev-parse', 'refs/tags/v0.14.1^{tree}']),
      git(world.source, ['rev-parse', 'v0.14.1:pkg']),
    );
    assert.deepEqual(
      world.tests.map((entry) => entry.split('@')[0]),
      [...Array<string>(3).fill(realpathSync(world.source)), world.mirror],
      'the consumer test runs on the preview before each push, and on the mirror (--remote) in final-check',
    );
  },
);

withWorld('verify rebuilds every release the line holds, a merged one included', async (world) => {
  await mirrorTwoReleases(world);
  for (const name of ['delete'] as const) {
    assert.equal(await step(world, name, 'v0.14.0'), 0);
    assert.equal(await step(world, name, 'v0.14.1'), 0);
  }
  world.printed.length = 0;
  assert.equal(await step(world, 'verify', undefined, { dryRun: true }), 0, world.printed.join('\n'));
  assert.ok(
    world.printed.some((line) => line.includes('holds v0.14.0') && line.includes('the build of v0.14.0 on no parent')),
  );
  assert.ok(world.printed.some((line) => line.includes('holds v0.14.1') && line.includes('(merge of ')));
});

withWorld('verify fails on a release commit that is not what build makes (another message)', async (world) => {
  await mirrorTwoReleases(world);
  const line = git(world.mirror, ['rev-parse', 'refs/heads/release/0.14.x']);
  const first = git(world.mirror, ['rev-list', '--max-parents=0', line]);
  const forged = git(world.mirror, ['commit-tree', `${first}^{tree}`, '-m', '@test/pkg 0.14.0'], {
    GIT_AUTHOR_NAME: 'Author',
    GIT_AUTHOR_EMAIL: 'author@example.com',
    GIT_COMMITTER_NAME: 'Author',
    GIT_COMMITTER_EMAIL: 'author@example.com',
  });
  git(world.mirror, ['update-ref', 'refs/heads/release/0.14.x', forged]);
  git(world.mirror, ['update-ref', '-d', 'refs/tags/v0.14.0']);
  git(world.mirror, ['update-ref', '-d', 'refs/tags/v0.14.1']);
  world.printed.length = 0;
  assert.equal(await step(world, 'verify', 'v0.14.0', { dryRun: true }), 1);
});

/** The commit build makes for `tag` on `parent`, written here by hand, so a test can place it on any parent. */
function buildLike(world: World, tag: string, parent: string): string {
  const sha = git(world.source, ['rev-parse', `${tag}^{commit}`]);
  const field = (format: string): string => git(world.source, ['log', '-1', `--format=${format}`, sha]);
  return git(
    world.source,
    [
      'commit-tree',
      git(world.source, ['rev-parse', `${tag}:pkg`]),
      ...(parent === '' ? [] : ['-p', parent]),
      '-m',
      `@test/pkg ${tag.slice(1)}`,
      '-m',
      `pkg of test-owner/source ${tag} (${sha}).`,
    ],
    {
      GIT_AUTHOR_NAME: field('%an'),
      GIT_AUTHOR_EMAIL: field('%ae'),
      GIT_AUTHOR_DATE: field('%aI'),
      GIT_COMMITTER_NAME: field('%an'),
      GIT_COMMITTER_EMAIL: field('%ae'),
      GIT_COMMITTER_DATE: field('%cI'),
    },
  );
}

withWorld('verify fails on a release built on a commit that does not hold the release before it', async (world) => {
  const first = buildLike(world, 'v0.14.0', '');
  const right = buildLike(world, 'v0.14.1', first);
  git(world.source, ['push', '-q', world.mirror, `${right}:refs/heads/release/0.14.x`]);
  assert.equal(await step(world, 'verify', 'v0.14.1', { dryRun: true }), 0, `control: ${world.printed.join('\n')}`);
  const empty = git(world.source, [
    'commit-tree',
    git(world.source, ['hash-object', '-t', 'tree', '/dev/null']),
    '-m',
    'x',
  ]);
  const wrong = buildLike(world, 'v0.14.1', empty);
  git(world.source, ['push', '-q', '--force', world.mirror, `${wrong}:refs/heads/release/0.14.x`]);
  assert.equal(await step(world, 'verify', 'v0.14.1', { dryRun: true }), 1);
});

withWorld('--dry-run writes nothing: no local branch, no mirror ref, no gh write', async (world) => {
  const before = refs(world.mirror);
  assert.equal(await step(world, 'main', 'v0.14.0', { dryRun: true }), 0);
  assert.equal(await step(world, 'build', 'v0.14.0', { dryRun: true }), 0);
  assert.equal(refs(world.mirror), before);
  assert.equal(git(world.source, ['branch', '--list', 'forge-*']), '');
  // With the preview and main in place, push, draft-release and publish in dry run still write nothing.
  assert.equal(await step(world, 'main', 'v0.14.0'), 0);
  assert.equal(await step(world, 'build', 'v0.14.0'), 0);
  const withMain = refs(world.mirror);
  assert.equal(await step(world, 'push', 'v0.14.0', { dryRun: true }), 0, world.printed.join('\n'));
  assert.equal(refs(world.mirror), withMain);
  assert.ok(world.printed.some((line) => line.startsWith('DRY RUN, would: push')));
  assert.equal(
    world.gh.filter(([, action]) => action !== 'view' && action !== 'list').length,
    0,
    'no gh write in a dry run',
  );
});

withWorld('npm first: a release npm does not serve equal to its render is never pushed', async (world) => {
  assert.equal(await step(world, 'main', 'v0.14.0'), 0);
  assert.equal(await step(world, 'build', 'v0.14.0'), 0);
  const before = refs(world.mirror);
  world.npm = { checked: [KEY], violations: [{ message: 'DISTR-09.2 npm differs' } as never], undecided: [] };
  assert.equal(await step(world, 'push', 'v0.14.0'), 1);
  world.npm = { checked: [KEY], violations: [], undecided: ['npmjs.com: HTTP 503'] };
  assert.equal(await step(world, 'push', 'v0.14.0'), 1, 'not decided is not a pass');
  assert.equal(refs(world.mirror), before);
});

withWorld('main moves only forward, to the highest published release', async (world) => {
  await mirrorTwoReleases(world);
  const highest = git(world.mirror, ['rev-parse', 'refs/tags/v0.14.1']);
  const older = git(world.mirror, ['rev-parse', 'refs/tags/v0.14.0']);
  // Behind: main moves forward.
  git(world.mirror, ['update-ref', 'refs/heads/main', older]);
  assert.equal(await step(world, 'main', 'v0.14.1', { dryRun: true }), 0);
  assert.equal(git(world.mirror, ['rev-parse', 'refs/heads/main']), older, 'a dry run moves nothing');
  assert.equal(await step(world, 'main', 'v0.14.1'), 0, world.printed.join('\n'));
  assert.equal(git(world.mirror, ['rev-parse', 'refs/heads/main']), highest);
  // Off the line: main never moves backwards or sideways.
  const stray = git(world.source, [
    'commit-tree',
    git(world.source, ['rev-parse', 'v0.14.0:pkg']),
    '-p',
    older,
    '-m',
    'stray',
  ]);
  git(world.source, ['push', '-q', world.mirror, `${stray}:refs/heads/main`, '--force']);
  assert.equal(await step(world, 'main', 'v0.14.1'), 1);
  assert.equal(git(world.mirror, ['rev-parse', 'refs/heads/main']), stray);
});

withWorld(
  "--all takes the releases of this branch's line only (DISTD-08)",
  async (world) => {
    world.printed.length = 0;
    await step(world, 'status', undefined);
    const ran = world.printed
      .filter((line) => line.startsWith('==> status'))
      .map((line) => line.slice('==> status '.length));
    assert.deepEqual(ran, ['v0.14.0', 'v0.14.1']);
  },
  ['0.13.0', '0.14.0', '0.14.1'],
  manifestOf('tree', '0.13.0'),
);

withWorld(
  'a release without README markers older than the first with them gets the backfill; a later one is refused',
  async (world) => {
    release(world.source, '0.14.0', 0, 'none');
    release(world.source, '0.14.1', 1, 'all');
    release(world.source, '0.14.2', 2, 'none');
    git(world.source, ['push', '-q', 'origin', '--tags']);
    assert.equal(await step(world, 'main', 'v0.14.0'), 0);
    assert.equal(await step(world, 'build', 'v0.14.0'), 0);
    assert.equal(await step(world, 'test', 'v0.14.0'), 0, world.printed.join('\n'));
    assert.match(world.tests.at(-1) ?? '', /backfill v0\.14\.0$/);
    // A local build of v0.14.2 alone, to test it: it drops the markers v0.14.1 has, so it needs --backfill.
    git(world.source, ['branch', 'forge-v0.14.2', buildLike(world, 'v0.14.2', '')]);
    assert.equal(await step(world, 'test', 'v0.14.2'), 1);
    assert.equal(await step(world, 'test', 'v0.14.2', { backfill: true }), 0);
  },
  [],
);

withWorld(
  'a rendered or two-way entry is refused: it goes through mirror import and git-sync',
  async (world) => {
    assert.equal(await step(world, 'status', 'v0.14.0'), 1);
  },
  ['0.14.0'],
  manifestOf('rendered'),
);

withWorld(
  'the publish guard runs first: an entry with no git destination is refused by can-publish --to git (DISTI-10)',
  async (world) => {
    const errors = mock.method(console, 'error', () => undefined);
    try {
      assert.equal(await step(world, 'status', 'v0.14.0'), 1);
    } finally {
      errors.mock.restore();
    }
    assert.deepEqual(
      errors.mock.calls.map((call) => call.arguments[0]),
      [`mirror: ${KEY} has no git destination: its distribution does not name git (DISTD-01)`],
    );
  },
  ['0.14.0'],
  { packages: { [KEY]: { distribution: { npm: { release: 'here', since: '0.14.0' } } } } } as unknown as NpmManifest,
);

/** Two lines on the mirror, by hand: release/0.13.x holds v0.13.0, release/0.14.x v0.14.0, both tagged; main on v0.13.0. */
function twoLines(world: World): { readonly old: string; readonly next: string } {
  const old = buildLike(world, 'v0.13.0', '');
  const next = buildLike(world, 'v0.14.0', '');
  git(world.source, [
    'push',
    '-q',
    world.mirror,
    `${old}:refs/heads/release/0.13.x`,
    `${next}:refs/heads/release/0.14.x`,
    `${old}:refs/heads/main`,
    `${old}:refs/tags/v0.13.0`,
    `${next}:refs/tags/v0.14.0`,
  ]);
  return { old, next };
}

withWorld(
  'main moves, by a forced update with a lease, from an older release onto the first release of a new line',
  async (world) => {
    const { next } = twoLines(world);
    assert.equal(await step(world, 'main', 'v0.14.0'), 0, world.printed.join('\n'));
    assert.equal(git(world.mirror, ['rev-parse', 'refs/heads/main']), next);
    assert.ok(world.printed.some((line) => line.startsWith('force, with a lease, main from')));
  },
  ['0.13.0', '0.14.0'],
  manifestOf('tree', '0.13.0'),
);

withWorld(
  'main does not move to a tag that does not hold its release, or that is not on its line',
  async (world) => {
    const { old } = twoLines(world);
    // The mirror's v0.14.0 tag, and its line, on a commit that holds v0.13.0's files.
    const wrong = git(world.source, ['commit-tree', git(world.source, ['rev-parse', 'v0.13.0:pkg']), '-m', 'wrong']);
    const line = git(world.mirror, ['rev-parse', 'refs/heads/release/0.14.x']);
    git(world.source, [
      'push',
      '-q',
      '--force',
      world.mirror,
      `${wrong}:refs/tags/v0.14.0`,
      `${wrong}:refs/heads/release/0.14.x`,
    ]);
    assert.equal(await step(world, 'main', 'v0.14.0'), 1);
    git(world.source, ['push', '-q', '--force', world.mirror, `${line}:refs/heads/release/0.14.x`]);
    // The right files, but off the line.
    const offLine = buildLike(world, 'v0.14.0', old);
    git(world.source, ['push', '-q', '--force', world.mirror, `${offLine}:refs/tags/v0.14.0`]);
    assert.equal(await step(world, 'main', 'v0.14.0'), 1);
    assert.equal(git(world.mirror, ['rev-parse', 'refs/heads/main']), old);
  },
  ['0.13.0', '0.14.0'],
  manifestOf('tree', '0.13.0'),
);

// scripts/forge-mirror-by-hand.sh chains the engine's steps: its reading of `status`, and the code it pins as reviewed.
const BY_HAND = readFileSync(join(import.meta.dirname, '..', '..', '..', 'scripts', 'forge-mirror-by-hand.sh'), 'utf8');

/** The step forge-mirror-by-hand.sh reads from a status output, with its own sed expression. */
function byHandNext(output: string): string {
  const expression = /NEXT="\$\(sed -n "([^"]+)" <<< "\$out"/.exec(BY_HAND)?.[1];
  assert.ok(expression !== undefined, 'forge-mirror-by-hand.sh reads NEXT with sed -n');
  const lines = execFileSync('sed', ['-n', expression.replaceAll('\\\\', '\\')], { input: output, encoding: 'utf8' });
  return lines.trim().split('\n').at(-1) ?? '';
}

withWorld("forge-mirror-by-hand.sh reads the next step from the engine's status", async (world) => {
  assert.equal(await step(world, 'status', 'v0.14.0'), 0);
  assert.equal(byHandNext(world.printed.join('\n')), 'main', 'an empty mirror: main first');
  await mirrorTwoReleases(world);
  world.printed.length = 0;
  assert.equal(await step(world, 'status', 'v0.14.1'), 0);
  assert.equal(byHandNext(world.printed.join('\n')), 'final-check');
});

test('forge-mirror-by-hand.sh pins the engine it runs, not only the scripts', () => {
  const pinned = /PINNED_PATHS=\(([^)]*)\)/.exec(BY_HAND)?.[1]?.split(/\s+/) ?? [];
  for (const path of [
    'scripts/forge-mirror-by-hand.sh',
    'scripts/forge-mirror.sh',
    'scripts/forge-consumer-test.sh',
    'fhevm-npm-cli',
    'fhevm-npm',
    'npm-manifest.json',
  ]) {
    assert.ok(pinned.includes(path), `${path} is pinned`);
  }
  assert.match(
    BY_HAND,
    /pinned_differences\(\) \{[^}]*git diff --name-only "\$PIN_COMMIT" -- "\$\{PINNED_PATHS\[@\]\}"[^}]*git ls-files --others/,
  );
});

withWorld(
  'a release whose README lacks one of the markers predates them: final-check runs the backfill (DISTI-09)',
  async (world) => {
    // As v0.14.0 and v0.14.1 of zama-ai/fhevm-forge: the quickstart marker, not the forge install one.
    release(world.source, '0.14.0', 0, 'quickstart');
    release(world.source, '0.14.1', 1, 'all');
    release(world.source, '0.14.2', 2, 'quickstart');
    git(world.source, ['push', '-q', 'origin', '--tags']);
    git(world.source, ['branch', 'forge-v0.14.0', buildLike(world, 'v0.14.0', '')]);
    assert.equal(await step(world, 'test', 'v0.14.0'), 0, world.printed.join('\n'));
    assert.match(world.tests.at(-1) ?? '', /backfill v0\.14\.0$/);
    // After the first release with every marker, a README without one is refused.
    git(world.source, ['branch', 'forge-v0.14.2', buildLike(world, 'v0.14.2', '')]);
    assert.equal(await step(world, 'test', 'v0.14.2'), 1);
  },
  [],
);
