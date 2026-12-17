import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectGenerationParity } from '../base/checks/generation-parity.ts';
import { printReport } from '../base/diagnostics.ts';
import { commitAll, parseTestNpmManifest, writeWorkspaceFile } from './helpers.ts';

const FAMILY = 'host-contracts-cleartext';
const CURRENT = `./${FAMILY}/v14`;
const PREVIOUS = `./${FAMILY}/v13`;
const BRANCH = 'release/0.13.x';
const TAG = 'v0.13.0';

const dev = (gen: string) => ({
  kind: 'dev',
  name: `@fhevm/${FAMILY}-${gen}-dev`,
  private: true,
  member: true,
  publishedRelPath: `./${FAMILY}/${gen}/pkg`,
});

type Origin = {
  readonly repository: string;
  readonly branch: string;
  readonly pin: { readonly commit: string; readonly tag?: string };
  readonly differs: readonly string[];
};

function manifest(origin: Origin | null, generations = true) {
  return parseTestNpmManifest({
    ...(generations ? { generations: { [FAMILY]: { current: CURRENT, previous: { path: PREVIOUS, origin } } } } : {}),
    packageJson: { published: { required: ['name'], excluded: [] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      [PREVIOUS]: dev('v13'),
      [CURRENT]: dev('v14'),
    },
  });
}

type ParityRepository = {
  readonly repository: string;
  readonly workspace: string;
  /** The commit the previous generation is pinned at: the head of BRANCH, tagged TAG. */
  readonly pin: string;
  readonly write: (path: string, text: string) => void;
  readonly remove: (path: string) => void;
  readonly commit: (message: string) => string;
  readonly git: (...args: string[]) => string;
};

/** A repository with the workspace in `sdk/`, the previous generation committed, branched and tagged as its pin. */
function parityRepository(): ParityRepository {
  const repository = mkdtempSync(join(tmpdir(), 'fhevm-npm-generation-parity-'));
  const workspace = join(repository, 'sdk');
  const git = (...args: string[]) => execFileSync('git', ['-C', repository, ...args], { encoding: 'utf8' }).trim();
  const write = (path: string, text: string) =>
    writeWorkspaceFile({ workspace, path: `${PREVIOUS.slice(2)}/${path}`, text });
  const remove = (path: string) => rmSync(join(workspace, PREVIOUS.slice(2), path));
  const commit = (message: string) => {
    commitAll({ repository, message });
    return git('rev-parse', 'HEAD');
  };

  write('package.json', '{}\n');
  write('a.ts', 'a\n');
  write('b.ts', 'b\n');
  const pin = commit('pin');
  git('branch', BRANCH);
  git('tag', TAG);

  return { repository, workspace, pin, write, remove, commit, git };
}

function origin(pin: string, overrides: Partial<Origin> = {}): Origin {
  return {
    repository: 'https://github.com/zama-ai/fhevm-mocks',
    branch: BRANCH,
    pin: { commit: pin },
    differs: [],
    ...overrides,
  };
}

/** Runs `body` on a fresh parity repository, and removes it afterwards. */
function withRepository(body: (repo: ParityRepository) => void): void {
  const repo = parityRepository();
  try {
    body(repo);
  } finally {
    rmSync(repo.repository, { recursive: true, force: true });
  }
}

const keys = (inspection: ReturnType<typeof inspectGenerationParity>) =>
  inspection.violations.map((violation) => violation.packageKey);

test('a previous generation equal to its pin passes, and says what it compared with', () => {
  withRepository((repo) => {
    const inspection = inspectGenerationParity(
      repo.workspace,
      manifest(origin(repo.pin, { pin: { commit: repo.pin, tag: TAG } })),
    );

    assert.deepEqual(inspection.violations, []);
    assert.deepEqual(inspection.checkedKeys, [PREVIOUS]);
    assert.deepEqual(inspection.successes, [
      `${PREVIOUS}: 3 tracked file(s) compared with pin ${repo.pin.slice(0, 12)} of ${BRANCH}, 0 listed in differs`,
    ]);
  });
});

test('a file changed, added or deleted since the pin is a violation unless differs lists it', () => {
  withRepository((repo) => {
    repo.write('a.ts', 'changed\n');
    repo.write('added.ts', 'new\n');
    repo.remove('b.ts');
    repo.commit('edit in place');

    const inspection = inspectGenerationParity(repo.workspace, manifest(origin(repo.pin)));
    assert.deepEqual(keys(inspection), [
      `./sdk/${PREVIOUS.slice(2)}/a.ts`,
      `./sdk/${PREVIOUS.slice(2)}/added.ts`,
      `./sdk/${PREVIOUS.slice(2)}/b.ts`,
    ]);
    assert.match(inspection.violations[0]?.message ?? '', /differs from the pin .* not listed in differs/);

    const listed = inspectGenerationParity(
      repo.workspace,
      manifest(origin(repo.pin, { differs: ['a.ts', 'added.ts', 'b.ts'] })),
    );
    assert.deepEqual(listed.violations, []);
  });
});

test("the generation's own package.json has no exemption: it differs only when differs lists it", () => {
  withRepository((repo) => {
    repo.write('package.json', '{ "name": "changed" }\n');
    repo.commit('edit package.json');

    assert.deepEqual(keys(inspectGenerationParity(repo.workspace, manifest(origin(repo.pin)))), [
      `./sdk/${PREVIOUS.slice(2)}/package.json`,
    ]);
    assert.deepEqual(
      inspectGenerationParity(repo.workspace, manifest(origin(repo.pin, { differs: ['package.json'] }))).violations,
      [],
    );
  });
});

test('a differs entry that equals the pin is stale, and is a violation', () => {
  withRepository((repo) => {
    const [violation, ...rest] = inspectGenerationParity(
      repo.workspace,
      manifest(origin(repo.pin, { differs: ['a.ts', 'gone.ts'] })),
    ).violations;

    assert.equal(violation?.packageKey, './npm-manifest.json');
    assert.match(violation?.message ?? '', /differs lists 'a\.ts', which equals the pin/);
    assert.match(rest[0]?.message ?? '', /differs lists 'gone\.ts', which equals the pin/);
    assert.equal(rest.length, 1);
  });
});

test('pin.tag must resolve to pin.commit; with no tag, no tag is checked', () => {
  withRepository((repo) => {
    const later = (repo.write('a.ts', 'later\n'), repo.commit('later'));
    repo.git('tag', 'v0.13.1');

    const moved = inspectGenerationParity(
      repo.workspace,
      manifest(origin(repo.pin, { pin: { commit: repo.pin, tag: 'v0.13.1' }, differs: ['a.ts'] })),
    );
    assert.deepEqual(
      moved.violations.map((violation) => violation.message),
      [`pin.tag v0.13.1 resolves to ${later}, not pin.commit ${repo.pin}`],
    );

    const missing = inspectGenerationParity(
      repo.workspace,
      manifest(origin(repo.pin, { pin: { commit: repo.pin, tag: 'v0.13.9' }, differs: ['a.ts'] })),
    );
    assert.match(missing.violations[0]?.message ?? '', /^pin\.tag v0\.13\.9 does not resolve in this clone/);
  });
});

test('pin.commit must be reachable from branch', () => {
  withRepository((repo) => {
    repo.git('checkout', '--quiet', '--orphan', 'elsewhere');
    repo.commit('unrelated root');
    repo.git('branch', '--force', BRANCH, 'elsewhere');
    repo.git('checkout', '--quiet', repo.pin);

    const [violation] = inspectGenerationParity(repo.workspace, manifest(origin(repo.pin))).violations;
    assert.equal(violation?.message, `pin.commit ${repo.pin} is not reachable from ${BRANCH}`);
  });
});

test('the remote-tracking copy of branch is used when the local branch is absent', () => {
  withRepository((repo) => {
    repo.git('update-ref', `refs/remotes/origin/${BRANCH}`, repo.pin);
    repo.git('branch', '--delete', '--force', BRANCH);

    const inspection = inspectGenerationParity(repo.workspace, manifest(origin(repo.pin)));
    assert.deepEqual(inspection.violations, []);
    assert.match(inspection.successes[0] ?? '', / of origin\/release\/0\.13\.x, /);
  });
});

test('a branch that resolves neither way, or a pin.commit missing from the clone, fails rather than skips', () => {
  withRepository((repo) => {
    repo.git('branch', '--delete', '--force', BRANCH);
    const [noBranch] = inspectGenerationParity(repo.workspace, manifest(origin(repo.pin))).violations;
    assert.match(
      noBranch?.message ?? '',
      /^branch release\/0\.13\.x resolves neither as release\/0\.13\.x nor as origin\//,
    );

    const absent = 'f'.repeat(40);
    const inspection = inspectGenerationParity(repo.workspace, manifest(origin(absent)));
    assert.deepEqual(keys(inspection), ['./npm-manifest.json']);
    assert.match(inspection.violations[0]?.message ?? '', /^pin\.commit f{40} is not in this clone/);
    assert.deepEqual(inspection.checkedKeys, []);
  });
});

test('an origin of null compares nothing, and says so in a note', () => {
  withRepository((repo) => {
    const inspection = inspectGenerationParity(repo.workspace, manifest(null));

    assert.deepEqual(inspection.violations, []);
    assert.deepEqual(inspection.checkedKeys, []);
    assert.deepEqual(inspection.notes, [`${PREVIOUS}: origin is null, so nothing is compared: the copy has no pin`]);
  });
});

test('no generations block at all checks nothing', () => {
  withRepository((repo) => {
    const inspection = inspectGenerationParity(repo.workspace, manifest(null, false));
    assert.deepEqual([inspection.checkedKeys, inspection.notes, inspection.violations], [[], [], []]);
  });
});

test('a note prints even at the quietest verbosity, and does not fail the run', () => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message: string) => warnings.push(message);
  try {
    printReport(
      {
        command: 'check generation-parity',
        checkedPackageKeys: [],
        checkedItemLabel: 'previous generation(s)',
        notes: [`${PREVIOUS}: origin is null, so nothing is compared: the copy has no pin`],
        violations: [],
      },
      0,
    );
  } finally {
    console.warn = original;
  }

  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? '', /^⚠️ {2}\.\/host-contracts-cleartext\/v13: origin is null/);
});
