import assert from 'node:assert/strict';
import test from 'node:test';

import { validateWorkspaces } from '../base/checks/workspaces.ts';
import { loadedPackage } from './helpers.ts';

// check workspaces decides NR-32 only. The workspaces of each root against its members, TOPOR-03.1 to 03.5, are CEL
// rules: test/check-cel.test.ts.

function workspaceRoot(workspaces: readonly string[]) {
  return loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true, workspaces: [...workspaces] },
  );
}

test('NR-32: one installation root holds one major of each dependency its private members declare', () => {
  const member = (key: string, group: string, hardhat: string) =>
    loadedPackage(
      key,
      { kind: 'internal-consumer', name: `${key.slice(2)}-dev`, private: true, member: true, dependencyGroup: group },
      { name: `${key.slice(2)}-dev`, private: true, devDependencies: { hardhat } },
    );
  const published = loadedPackage(
    './published',
    { kind: 'published', name: '@scope/library', member: true },
    { name: '@scope/library', version: '1.0.0', peerDependencies: { hardhat: '^2.0.0' } },
  );

  // Two groups with two hardhat majors in the one root '.': both members are reported.
  const shared = [
    workspaceRoot(['v2', 'v3', 'published']),
    member('./v2', 'hardhat/v2', '^2.29.1'),
    member('./v3', 'hardhat/v3', '^3.20.0'),
    published,
  ];
  assert.deepEqual(
    validateWorkspaces(shared).map((violation) => `${violation.rule} ${violation.packageKey}`),
    ['NR-32 ./v2/package.json', 'NR-32 ./v3/package.json'],
  );

  // One major in the root, and a published payload's peer range does not count.
  const single = [workspaceRoot(['v2', 'published']), member('./v2', 'hardhat/v2', '^2.29.1'), published];
  assert.deepEqual(validateWorkspaces(single), []);
});
