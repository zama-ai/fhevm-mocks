import type { GitRunner } from '../base/version-apply.ts';
import type { ConsumerLockPin } from '../base/checks/consumer-lockfiles.ts';
import type { GeneratedVersionFile, InstallationLock } from '../base/version-check.ts';
import type { VersionsFile } from '../base/versions.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  centralDiffAgainstHead,
  classifyWorktree,
  formatPlan,
  planDerivedWrites,
  previousGenerationMoves,
} from '../base/version-apply.ts';
import { loadedPackage } from './helpers.ts';

const _versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: './fhevm-npm/schemas/versions.schema.json',
  schemaVersion: 1,
  packages,
});

/**
 * A throwaway repository whose `sdk/` holds the central file, committed at the given versions.
 */
function _repoWithCentral(committed: Record<string, string>): {
  readonly root: string;
  readonly workspace: string;
} {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-apply-'));
  const workspace = join(root, 'sdk');
  mkdirSync(workspace);
  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
    });
  git('init', '-q');
  writeFileSync(join(workspace, 'versions.json'), JSON.stringify(_versions(committed), null, 2));
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'central');
  return {
    root,
    workspace,
  };
}

test('the worktree is clean, carries only the central edit, or is dirty with the offending paths', () => {
  const { root, workspace } = _repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    assert.deepEqual(classifyWorktree(workspace), { kind: 'clean' });
    writeFileSync(join(workspace, 'versions.json'), JSON.stringify(_versions({ './plugin/pkg': '0.13.1' }), null, 2));
    assert.deepEqual(classifyWorktree(workspace), { kind: 'central-edit' });
    writeFileSync(join(workspace, 'stray.txt'), 'x');
    assert.deepEqual(classifyWorktree(workspace), {
      kind: 'dirty',
      paths: ['sdk/versions.json', 'sdk/stray.txt'],
    });
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('a staged central edit is dirty too: the operation wants the unstaged file it can diff against HEAD', () => {
  const { root, workspace } = _repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    writeFileSync(join(workspace, 'versions.json'), JSON.stringify(_versions({ './plugin/pkg': '0.13.1' }), null, 2));
    execFileSync('git', ['add', '.'], { cwd: root });
    assert.equal(classifyWorktree(workspace).kind, 'dirty');
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('the central diff lists forward moves and new entries, and refuses a version that does not increase', () => {
  const { root, workspace } = _repoWithCentral({
    './plugin/pkg': '0.13.0',
    './library/pkg': '1.0.0',
  });
  try {
    const edited = _versions({
      './plugin/pkg': '0.13.1',
      './library/pkg': '1.0.0',
      './new/pkg': '0.1.0',
    });
    assert.deepEqual(
      centralDiffAgainstHead({
        workspaceRoot: workspace,
        versions: edited,
      }),
      [
        {
          key: './plugin/pkg',
          from: '0.13.0',
          to: '0.13.1',
        },
        {
          key: './new/pkg',
          to: '0.1.0',
        },
      ],
    );
    const prerelease = _versions({
      './plugin/pkg': '0.14.0-alpha.0',
      './library/pkg': '1.0.0',
    });
    assert.equal(
      centralDiffAgainstHead({
        workspaceRoot: workspace,
        versions: prerelease,
      })[0]?.to,
      '0.14.0-alpha.0',
    );
    const backwards = _versions({
      './plugin/pkg': '0.12.9',
      './library/pkg': '1.0.0',
    });
    assert.throws(
      () =>
        centralDiffAgainstHead({
          workspaceRoot: workspace,
          versions: backwards,
        }),
      /only moves forward/,
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('the version of the previous generation does not move here: its own release branch owns it', () => {
  const families = [
    {
      family: 'host',
      current: './host/v14',
      previous: './host/v13',
    },
  ];
  const current = {
    key: './host/v14/pkg',
    from: '0.14.2',
    to: '0.14.3',
  };
  assert.deepEqual(previousGenerationMoves(families, [current]), []);
  assert.deepEqual(
    previousGenerationMoves(families, [
      current,
      {
        key: './host/v13/pkg',
        from: '0.13.1',
        to: '0.13.2',
      },
    ]),
    ["'./host/v13/pkg' is the previous generation, released from release/0.13.x: set it back to 0.13.1"],
  );
  // Its entry can be written once, when the file does not have it yet.
  assert.deepEqual(
    previousGenerationMoves(families, [
      {
        key: './host/v13/pkg',
        to: '0.13.1',
      },
    ]),
    [],
  );
});

test('--allow-downgrade accepts a version that does not increase, such as a release turned prerelease', () => {
  const { root, workspace } = _repoWithCentral({ './plugin/pkg': '0.13.0' });
  try {
    // SemVer §11 sorts a prerelease below its own release, so this reads as a downgrade even though it is
    // the ordinary way to reopen an unpublished version for more prereleases.
    const reopened = _versions({ './plugin/pkg': '0.13.0-0' });
    assert.throws(
      () =>
        centralDiffAgainstHead({
          workspaceRoot: workspace,
          versions: reopened,
        }),
      /only moves forward/,
    );
    assert.deepEqual(
      centralDiffAgainstHead({
        workspaceRoot: workspace,
        versions: reopened,
        allowDowngrade: true,
      }),
      [
        {
          key: './plugin/pkg',
          from: '0.13.0',
          to: '0.13.0-0',
        },
      ],
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('the plan names every derived field that disagrees: package.json versions and lockfile member lines', () => {
  const plugin = loadedPackage(
    './cluster/plugin/pkg',
    {
      kind: 'published',
      name: '@scope/plugin',
      member: true,
      memberOf: './cluster',
    },
    {
      name: '@scope/plugin',
      version: '0.13.0',
    },
  );
  const library = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.0.0',
    },
  );
  const locks: InstallationLock[] = [
    {
      rootKey: '.',
      rootDirectory: '/workspace',
      entries: { 'library/pkg': { version: '1.0.0' } },
    },
    {
      rootKey: './cluster',
      rootDirectory: '/workspace/cluster',
      entries: {
        'plugin/pkg': { version: '0.13.0' },
        '../library/pkg': { version: '1.0.0' },
      },
    },
  ];
  const central = _versions({
    './library/pkg': '1.0.0',
    './cluster/plugin/pkg': '0.13.1',
  });
  const writes = planDerivedWrites({
    workspaceRoot: '/workspace',
    packages: [plugin, library],
    versions: central,
    locks,
  });
  assert.deepEqual(writes, [
    {
      path: 'cluster/plugin/pkg/package.json',
      description: 'version',
      from: '0.13.0',
      to: '0.13.1',
    },
    {
      path: 'cluster/package-lock.json',
      description: 'plugin/pkg version',
      from: '0.13.0',
      to: '0.13.1',
    },
  ]);
  // The library agrees everywhere, so a plan for it alone is empty and says so.
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks,
    }),
    [],
  );

  const text = formatPlan(
    {
      transitions: [
        {
          key: './cluster/plugin/pkg',
          from: '0.13.0',
          to: '0.13.1',
        },
      ],
      writes,
    },
    [plugin],
  );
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
    formatPlan(
      {
        transitions: [],
        writes: [],
      },
      [],
    ),
    'no central edit\nnothing to reconcile: derived files already agree',
  );
});

test('the plan rewrites a stale generated version file between package.json and the lockfiles', () => {
  const library = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.0.0',
    },
  );
  const file: GeneratedVersionFile = {
    packageKey: './library/pkg',
    path: 'src/Version.sol',
    pattern: /VERSION = "([^"]*)";/,
    regenerate: '`npm run generate:version`',
  };
  const locks: InstallationLock[] = [
    {
      rootKey: '.',
      rootDirectory: '/workspace',
      entries: { 'library/pkg': { version: '1.0.0' } },
    },
  ];
  const central = _versions({ './library/pkg': '1.0.1' });
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks,
      generated: [
        {
          file,
          version: '1.0.0-1',
        },
      ],
    }),
    [
      {
        path: 'library/pkg/package.json',
        description: 'version',
        from: '1.0.0',
        to: '1.0.1',
      },
      {
        path: 'library/pkg/src/Version.sol',
        description: 'generated version',
        from: '1.0.0-1',
        to: '1.0.1',
        pattern: file.pattern,
      },
      {
        path: 'package-lock.json',
        description: 'library/pkg version',
        from: '1.0.0',
        to: '1.0.1',
      },
    ],
  );
  // Already agreeing: nothing to write for it.
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks: [],
      generated: [
        {
          file,
          version: '1.0.1',
        },
      ],
    }).length,
    1,
  );
  // Unreadable: refused at plan time, before anything is written.
  assert.throws(
    () =>
      planDerivedWrites({
        workspaceRoot: '/workspace',
        packages: [library],
        versions: central,
        locks: [],
        generated: [
          {
            file,
            version: undefined,
          },
        ],
      }),
    /embeds no version matching .* run `npm run generate:version`/,
  );
});

test('the plan edits stale consumer lockfile pins in place, once per versioned node', () => {
  const library = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.0.1',
    },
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
    payload: {
      key: './library/pkg',
      name: '@scope/library',
      version: '1.0.1',
      directory: '/workspace/library/pkg',
    },
    ...overrides,
  });
  const central = _versions({ './library/pkg': '1.0.1' });
  const write = {
    path: 'library/test-consumer/esm/package-lock.json',
    description: 'node_modules/@scope/library version',
    from: '1.0.0',
    to: '1.0.1',
    lockNode: 'node_modules/@scope/library',
  };
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks: [],
      generated: [],
      consumerPins: [pin({}), pin({})],
    }),
    [write],
  );
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks: [],
      generated: [],
      consumerPins: [pin({ version: '1.0.1' })],
    }),
    [],
  );
  assert.deepEqual(
    planDerivedWrites({
      workspaceRoot: '/workspace',
      packages: [library],
      versions: central,
      locks: [],
      generated: [],
      consumerPins: [
        pin({
          link: true,
          version: undefined,
        }),
      ],
    }),
    [],
  );
  assert.throws(
    () =>
      planDerivedWrites({
        workspaceRoot: '/workspace',
        packages: [library],
        versions: central,
        locks: [],
        generated: [],
        consumerPins: [pin({ version: undefined })],
      }),
    /records no version .*test-consumer-regenerate-package-lock/,
  );
});

test('an injected git runner is honored, so the classifier is testable without a repository', () => {
  const git: GitRunner = (args: readonly string[]) => (args[0] === 'rev-parse' ? 'sdk/\n' : ' M sdk/versions.json\n');
  assert.deepEqual(classifyWorktree('/anywhere', git), { kind: 'central-edit' });
});
