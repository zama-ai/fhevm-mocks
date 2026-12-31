import type { LoadedPackage } from '../base/npm.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { validateWorkspaces } from '../base/checks/workspaces.ts';
import { loadedPackage } from './helpers.ts';

test('accepts the exact explicit workspace member set', () => {
  const root = _workspaceRoot(['dev', 'published']);
  const packages = [root, _devPackage(), _publishedPackage('./published', '@scope/library', true)];
  assert.deepEqual(validateWorkspaces(packages), []);
});

test('reports globs, missing members, standalone members, and duplicate published names', () => {
  const root = _workspaceRoot(['packages/*', 'standalone', 'published-a', 'published-b']);
  const packages = [
    root,
    _devPackage(),
    loadedPackage(
      './standalone',
      {
        kind: 'standalone',
        name: 'consumer',
        member: false,
      },
      { name: 'consumer' },
    ),
    _publishedPackage('./published-a', '@scope/library', true),
    _publishedPackage('./published-b', '@scope/library', true),
  ];

  const violations = validateWorkspaces(packages);
  assert.equal(violations.filter((violation: Violation) => violation.rule === 'NR-02').length, 2);
  assert.equal(violations.filter((violation: Violation) => violation.rule === 'NR-04').length, 2);
  assert.equal(violations.filter((violation: Violation) => violation.rule === 'NR-05').length, 1);
});

function _workspaceRoot(workspaces: readonly string[]): LoadedPackage {
  return loadedPackage(
    '.',
    {
      kind: 'workspace-root',
      name: 'workspace',
      private: true,
      member: false,
    },
    {
      name: 'workspace',
      private: true,
      workspaces: [...workspaces],
    },
  );
}

function _devPackage(): LoadedPackage {
  return loadedPackage(
    './dev',
    {
      kind: 'dev',
      name: '@scope/dev-owner-dev',
      private: true,
      member: true,
      publishedRelPath: './published',
    },
    {
      name: '@scope/dev-owner-dev',
      private: true,
    },
  );
}

function _publishedPackage(key: string, name: string, member: boolean): LoadedPackage {
  return loadedPackage(
    key,
    {
      kind: 'published',
      name,
      member,
    },
    {
      name,
      version: '1.0.0',
    },
  );
}

test('validates each installation root independently, and published names across every root', () => {
  const clusterRoot = loadedPackage(
    './hardhat/v2',
    {
      kind: 'workspace-root',
      name: '@scope/hh-v2-cluster',
      private: true,
      member: false,
    },
    {
      name: '@scope/hh-v2-cluster',
      private: true,
      workspaces: ['plugin/pkg'],
    },
  );
  const packages = [
    _workspaceRoot(['dev', 'published']),
    _devPackage(),
    _publishedPackage('./published', '@scope/library', true),
    clusterRoot,
    loadedPackage(
      './hardhat/v2/plugin/pkg',
      {
        kind: 'published',
        name: '@scope/library',
        member: true,
        memberOf: './hardhat/v2',
      },
      {
        name: '@scope/library',
        version: '2.0.0',
      },
    ),
  ];
  // Each root's workspaces array is complete, but one published name has a member in two roots (NR-04).
  assert.deepEqual(
    validateWorkspaces(packages)
      .map((violation: Violation) => `${violation.rule} ${violation.packageKey}`)
      .sort(),
    ['NR-04 ./hardhat/v2/plugin/pkg/package.json', 'NR-04 ./published/package.json'],
  );
});

test("flags a cluster root's missing member, and a '.'-rooted member living inside a cluster", () => {
  const clusterRoot = loadedPackage(
    './hardhat/v2',
    {
      kind: 'workspace-root',
      name: '@scope/hh-v2-cluster',
      private: true,
      member: false,
    },
    {
      name: '@scope/hh-v2-cluster',
      private: true,
      workspaces: [],
    },
  );
  const strayMember = loadedPackage(
    './hardhat/v2/e2e',
    {
      kind: 'internal-consumer',
      name: '@scope/e2e-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/e2e-dev',
      private: true,
    },
  );
  const clusterMember = loadedPackage(
    './hardhat/v2/plugin/pkg',
    {
      kind: 'published',
      name: '@scope/plugin',
      member: true,
      memberOf: './hardhat/v2',
    },
    {
      name: '@scope/plugin',
      version: '2.0.0',
    },
  );

  const violations = validateWorkspaces([
    _workspaceRoot(['dev', 'published', 'hardhat/v2/e2e']),
    _devPackage(),
    _publishedPackage('./published', '@scope/library', true),
    clusterRoot,
    strayMember,
    clusterMember,
  ]);
  assert.ok(
    violations.some((v: Violation) => v.rule === 'NR-02' && v.packageKey === './hardhat/v2/plugin/pkg/package.json'),
    'the cluster member missing from the cluster workspaces array must be flagged',
  );
  assert.ok(
    violations.some((v: Violation) => v.rule === 'member-of' && v.packageKey === './hardhat/v2/e2e/package.json'),
    "a '.'-rooted member inside the cluster must be told to declare memberOf",
  );
});

test('NR-02: a package that is not an installation root may not list a glob in workspaces either', () => {
  const standalone = loadedPackage(
    './consumer',
    {
      kind: 'standalone',
      name: 'consumer',
      member: false,
    },
    {
      name: 'consumer',
      private: true,
      workspaces: ['*'],
    },
  );
  const violations = validateWorkspaces([
    _workspaceRoot(['dev', 'published']),
    _devPackage(),
    _publishedPackage('./published', '@scope/library', true),
    standalone,
  ]);

  assert.deepEqual(
    violations.map((violation: Violation) => `${violation.rule} ${violation.packageKey}`),
    ['NR-02 ./consumer/package.json'],
  );
});

test('NR-32: one installation root holds one major of each dependency its private members declare', () => {
  const member = (key: string, group: string, hardhat: string): LoadedPackage =>
    loadedPackage(
      key,
      {
        kind: 'internal-consumer',
        name: `${key.slice(2)}-dev`,
        private: true,
        member: true,
        dependencyGroup: group,
      },
      {
        name: `${key.slice(2)}-dev`,
        private: true,
        devDependencies: { hardhat },
      },
    );
  const published = loadedPackage(
    './published',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.0.0',
      peerDependencies: { hardhat: '^2.0.0' },
    },
  );

  // Two groups with two hardhat majors in the one root '.': both members are reported.
  const shared = [
    _workspaceRoot(['v2', 'v3', 'published']),
    member('./v2', 'hardhat/v2', '^2.29.1'),
    member('./v3', 'hardhat/v3', '^3.20.0'),
    published,
  ];
  assert.deepEqual(
    validateWorkspaces(shared).map((violation: Violation) => `${violation.rule} ${violation.packageKey}`),
    ['NR-32 ./v2/package.json', 'NR-32 ./v3/package.json'],
  );

  // One major in the root, and a published payload's peer range does not count.
  const single = [_workspaceRoot(['v2', 'published']), member('./v2', 'hardhat/v2', '^2.29.1'), published];
  assert.deepEqual(validateWorkspaces(single), []);
});
