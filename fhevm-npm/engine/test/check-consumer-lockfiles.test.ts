import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';

import { validateConsumerLockfiles } from '../base/checks/consumer-lockfiles.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { loadedPackage } from './helpers.ts';

// A workspace shaped like ours, in memory: a plugin payload depending on one of two same-named host payloads,
// an isolated consumer fixture of the plugin, and versions.json for all three payloads.
const WORKSPACE = '/workspace';
const VERSIONS = {
  $schema: './fhevm-npm/schemas/versions.schema.json',
  schemaVersion: 1,
  packages: {
    './host/v13/pkg': '0.13.0',
    './host/v14/pkg': '0.14.0-0',
    './plugin/pkg': '0.14.0-0',
  },
} as const;

function packages(): LoadedPackage[] {
  const published = (key: string, name: string, extra: Record<string, unknown> = {}): LoadedPackage =>
    loadedPackage(key, { kind: 'published', name, member: false, ...extra }, { name });
  return [
    published('./host/v13/pkg', '@scope/host'),
    published('./host/v14/pkg', '@scope/host'),
    published('./plugin/pkg', '@scope/plugin', { consumerTests: { esm: ['./plugin/test-consumer/esm'] } }),
    loadedPackage(
      './plugin/test-consumer/esm',
      { kind: 'standalone', name: 'plugin-consumer', member: false },
      { name: 'plugin-consumer' },
    ),
  ];
}

/** The consumer lock npm would write for `plugin/pkg` depending on `host/<gen>/pkg`, at the given versions. */
function lock(gen: 'v13' | 'v14', pluginVersion: string, hostVersion: string): string {
  return JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': { name: 'plugin-consumer', devDependencies: { '@scope/plugin': 'file:../../pkg' } },
      'node_modules/@scope/plugin': { version: pluginVersion, resolved: 'file:../../pkg' },
      'node_modules/@scope/host': { version: hostVersion, resolved: `file:../../../host/${gen}/pkg` },
      'node_modules/left-pad': {
        version: '1.3.0',
        resolved: 'https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz',
      },
    },
  });
}

function files(lockText: string, pluginDependsOn: 'v13' | 'v14' = 'v14'): Map<string, string> {
  return new Map([
    [join(WORKSPACE, 'plugin/test-consumer/esm/package-lock.json'), lockText],
    [
      join(WORKSPACE, 'plugin/test-consumer/esm/package.json'),
      JSON.stringify({ name: 'plugin-consumer', devDependencies: { '@scope/plugin': 'file:../../pkg' } }),
    ],
    [
      join(WORKSPACE, 'plugin/pkg/package.json'),
      JSON.stringify({
        name: '@scope/plugin',
        dependencies: { '@scope/host': `file:../../host/${pluginDependsOn}/pkg` },
      }),
    ],
    [join(WORKSPACE, 'host/v13/pkg/package.json'), JSON.stringify({ name: '@scope/host' })],
    [join(WORKSPACE, 'host/v14/pkg/package.json'), JSON.stringify({ name: '@scope/host' })],
  ]);
}

const run = (fs: Map<string, string>) =>
  validateConsumerLockfiles(WORKSPACE, packages(), VERSIONS, (file) => fs.get(file));

test('a lock pinning every payload at its versions.json version, on the declared paths, is clean', () => {
  assert.deepEqual(run(files(lock('v14', '0.14.0-0', '0.14.0-0'))), []);
});

test('a published node whose version disagrees with versions.json is reported with the fix', () => {
  const violations = run(files(lock('v14', '0.13.0', '0.14.0-0')));
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.rule, 'NR-66');
  assert.equal(violations[0]?.packageKey, './plugin/test-consumer/esm/package-lock.json');
  assert.match(
    violations[0]?.message ?? '',
    /pins @scope\/plugin@0\.13\.0, but versions\.json says \.\/plugin\/pkg is 0\.14\.0-0/,
  );
  assert.match(violations[0]?.message ?? '', /test-consumer-regenerate-package-lock \.\/plugin\/test-consumer\/esm/);
});

test('a same-named payload resolved to the generation the depender no longer names is reported, even at its own right version', () => {
  // Exactly the shape found in hardhat/v3/plugin/test-consumer/esm: 0.13.0 IS `host/v13/pkg`'s version, so the
  // version assertion alone is silent; the path assertion is what speaks.
  const violations = run(files(lock('v13', '0.14.0-0', '0.13.0'), 'v14'));
  assert.equal(violations.length, 1);
  assert.match(
    violations[0]?.message ?? '',
    /resolves @scope\/host to node_modules\/@scope\/host → 'file:\.\.\/\.\.\/\.\.\/host\/v13\/pkg', but \.\/plugin\/pkg\/package\.json depends on \.\/host\/v14\/pkg/,
  );
});

test('LOCKI-08: a payload node without a file: resolved (registry, git+, bare path, or missing) is reported under LOCKR-03.1', () => {
  const foreign = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/@scope/plugin': {
        version: '0.14.0-0',
        resolved: 'https://registry.npmjs.org/@scope/plugin/-/plugin-0.14.0-0.tgz',
      },
      'node_modules/@scope/host': { version: '0.14.0-0', resolved: 'file:../../../elsewhere/pkg' },
    },
  });
  const violations = run(files(foreign));
  assert.ok(violations.some((v) => v.subRule === 'LOCKR-03.1' && v.message.includes('@scope/plugin')));
  assert.ok(
    violations.some(
      (v) =>
        v.subRule === 'LOCKR-03.1' &&
        /resolves @scope\/host to 'file:\.\.\/\.\.\/\.\.\/elsewhere\/pkg', which is not a published payload/.test(
          v.message,
        ),
    ),
  );

  for (const badResolved of [undefined, 'git+ssh://git@github.com/org/repo.git', '../../../host/v13/pkg']) {
    const mutated = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': {},
        'node_modules/@scope/plugin': { version: '0.14.0-0', resolved: 'file:../../pkg' },
        'node_modules/@scope/host':
          badResolved === undefined ? { version: '0.14.0-0' } : { version: '0.14.0-0', resolved: badResolved },
      },
    });
    const findings = run(files(mutated));
    assert.ok(
      findings.some((v) => v.subRule === 'LOCKR-03.1' && v.message.includes('@scope/host')),
      `expected LOCKR-03.1 for resolved=${String(badResolved)}`,
    );
  }

  const missing = JSON.stringify({
    lockfileVersion: 3,
    packages: { '': {}, 'node_modules/@scope/plugin': { version: '0.14.0-0', resolved: 'file:../../pkg' } },
  });
  const gone = run(files(missing));
  assert.equal(gone.length, 1);
  assert.equal(gone[0]?.subRule, 'LOCKR-03.2');
  assert.match(gone[0]?.message ?? '', /has no node for @scope\/host, which \.\/plugin\/pkg\/package\.json depends on/);
});

test('LOCKI-09: a file: node pointing at a published package with a different name is reported under LOCKR-03.1', () => {
  const wrongPackage = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/@scope/plugin': { version: '0.14.0-0', resolved: 'file:../../../host/v14/pkg' },
      'node_modules/@scope/host': { version: '0.14.0-0', resolved: 'file:../../../host/v14/pkg' },
    },
  });
  const violations = run(files(wrongPackage));
  assert.ok(violations.some((v) => v.subRule === 'LOCKR-03.1' && v.message.includes('@scope/plugin')));
});

test('LOCKI-10: a payload node with link: true is reported under LOCKR-03.1; member consumers and missing locks stay ignored', () => {
  const fs = files(lock('v14', '0.14.0-0', '0.14.0-0'));
  fs.delete(join(WORKSPACE, 'plugin/test-consumer/esm/package-lock.json'));
  assert.deepEqual(run(fs), [], 'a missing lock is rule NR-64, not this one');

  const linked = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/@scope/plugin': { resolved: '../../pkg', link: true },
      '../../pkg': { version: '0.14.0-0' },
      'node_modules/@scope/host': { version: '0.14.0-0', resolved: 'file:../../../host/v14/pkg' },
    },
  });
  const linkViolations = run(files(linked));
  assert.ok(
    linkViolations.some((v) => v.subRule === 'LOCKR-03.1' && /link: true/.test(v.message)),
    'LOCKR-03.1 forbids link: true payload nodes',
  );

  const member = packages().map((pkg) =>
    pkg.key === './plugin/test-consumer/esm' ? { ...pkg, inventory: { ...pkg.inventory, member: true } } : pkg,
  );
  assert.deepEqual(
    validateConsumerLockfiles(WORKSPACE, member, VERSIONS, (file) => files(lock('v13', '0.13.0', '0.13.0')).get(file)),
    [],
    'a member consumer is covered by its installation root',
  );
});

test('LOCKI-11: file: dependencies in peerDependencies and optionalDependencies are checked under LOCKR-03.2', () => {
  for (const field of ['peerDependencies', 'optionalDependencies'] as const) {
    const fs = files(lock('v13', '0.14.0-0', '0.13.0'), 'v14');
    fs.set(
      join(WORKSPACE, 'plugin/pkg/package.json'),
      JSON.stringify({ name: '@scope/plugin', [field]: { '@scope/host': 'file:../../host/v14/pkg' } }),
    );
    const violations = run(fs);
    assert.equal(violations.length, 1, `expected violation for ${field}`);
    assert.equal(violations[0]?.subRule, 'LOCKR-03.2');
    assert.match(violations[0]?.message ?? '', /depends on \.\/host\/v14\/pkg/);
  }
});

test('LOCKI-12: a nested node shadowing the root node with the wrong generation fails LOCKR-03.2', () => {
  const shadowed = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/@scope/plugin': { version: '0.14.0-0', resolved: 'file:../../pkg' },
      'node_modules/@scope/host': { version: '0.14.0-0', resolved: 'file:../../../host/v14/pkg' },
      'node_modules/@scope/plugin/node_modules/@scope/host': {
        version: '0.13.0',
        resolved: 'file:../../../host/v13/pkg',
      },
    },
  });
  const violations = run(files(shadowed, 'v14'));
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.subRule, 'LOCKR-03.2');
  assert.match(violations[0]?.message ?? '', /node_modules\/@scope\/plugin\/node_modules\/@scope\/host/);
});

test('LOCKI-13: an aliased payload node (via node.name) resolved to npmjs.com fails LOCKR-03.1', () => {
  const aliased = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/@scope/plugin': { version: '0.14.0-0', resolved: 'file:../../pkg' },
      'node_modules/@scope/host': { version: '0.14.0-0', resolved: 'file:../../../host/v14/pkg' },
      'node_modules/host-alias': {
        name: '@scope/host',
        version: '0.14.0-0',
        resolved: 'https://registry.npmjs.org/@scope/host/-/host-0.14.0-0.tgz',
      },
    },
  });
  const violations = run(files(aliased));
  assert.equal(violations.length, 1);
  assert.equal(violations[0]?.subRule, 'LOCKR-03.1');
  assert.match(violations[0]?.message ?? '', /node_modules\/host-alias: resolves @scope\/host/);
});
