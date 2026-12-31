import type { LoadedPackage } from '../base/npm.ts';
import type { InstallationLock, GeneratedVersionFile } from '../base/version-check.ts';
import type { ConsumerLockPin } from '../base/checks/consumer-lockfiles.ts';
import type { VersionsFile } from '../base/versions.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  readGeneratedVersions,
  readInstallationLocks,
  validateConsumerLockfileVersions,
  validateGeneratedVersions,
  validateLockfileMemberVersions,
  validatePackageVersions,
} from '../base/version-check.ts';
import { loadedPackage } from './helpers.ts';

const _versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: './fhevm-npm/schemas/versions.schema.json',
  schemaVersion: 1,
  packages,
});

const _library = (version: string): LoadedPackage =>
  loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version,
    },
  );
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
    version: '0.4.2',
  },
);

test('a package.json version must equal the central one; payloads the file lacks are not compared here', () => {
  const central = _versions({ './library/pkg': '1.2.3' });
  assert.deepEqual(validatePackageVersions([_library('1.2.3'), plugin], central), []);
  assert.deepEqual(validatePackageVersions([_library('1.2.4'), plugin], central), [
    {
      rule: 'NR-37',
      packageKey: './library/pkg/package.json',
      message: 'package.json has 1.2.4; central version is 1.2.3 — run `version apply`',
    },
  ]);
});

test('every lockfile entry resolving to a payload directory must record the central version', () => {
  // The sdk root lists the library as a member; the cluster root links it cross-root by relative path.
  const locks: InstallationLock[] = [
    {
      rootKey: '.',
      rootDirectory: '/workspace',
      entries: {
        '': {},
        'library/pkg': { version: '1.2.3' },
      },
    },
    {
      rootKey: './cluster',
      rootDirectory: '/workspace/cluster',
      entries: {
        'plugin/pkg': { version: '0.4.2' },
        '../library/pkg': { version: '1.2.2' },
        'node_modules/@scope/library': {}, // a link entry: no version, never compared
      },
    },
  ];
  const central = _versions({
    './library/pkg': '1.2.3',
    './cluster/plugin/pkg': '0.4.2',
  });
  assert.deepEqual(validateLockfileMemberVersions([_library('1.2.3'), plugin], central, locks), [
    {
      rule: 'NR-37',
      packageKey: './cluster/package-lock.json',
      message: "records 1.2.2 for '../library/pkg'; central version is 1.2.3 — run `version apply`",
    },
  ]);
});

test('readInstallationLocks reads one lockfile per installation root and skips roots without one', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-check-'));
  try {
    mkdirSync(join(root, 'cluster'), { recursive: true });
    writeFileSync(
      join(root, 'package-lock.json'),
      JSON.stringify({
        packages: {
          '': {},
          'library/pkg': { version: '1.2.3' },
        },
      }),
    );
    const locks = readInstallationLocks(root, [_library('1.2.3'), plugin]);
    assert.deepEqual(
      locks.map((lock: InstallationLock) => [lock.rootKey, Object.keys(lock.entries)]),
      [['.', ['', 'library/pkg']]],
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

const versionSol: GeneratedVersionFile = {
  packageKey: './library/pkg',
  path: 'src/Version.sol',
  pattern: /VERSION = "([^"]*)";/,
  regenerate: '`npm run generate:version`',
};

test('a generated version file must embed the central version; payloads the file lacks are not compared', () => {
  const central = _versions({ './library/pkg': '1.2.3' });
  assert.deepEqual(
    validateGeneratedVersions([_library('1.2.3')], central, [
      {
        file: versionSol,
        version: '1.2.3',
      },
    ]),
    [],
  );
  assert.deepEqual(
    validateGeneratedVersions([_library('1.2.3')], central, [
      {
        file: versionSol,
        version: '1.2.3-1',
      },
    ]),
    [
      {
        rule: 'NR-37',
        packageKey: './library/pkg/src/Version.sol',
        message: 'embeds 1.2.3-1; central version is 1.2.3 — run `version apply`',
      },
    ],
  );
  assert.deepEqual(
    validateGeneratedVersions([_library('1.2.3')], central, [
      {
        file: versionSol,
        version: undefined,
      },
    ]),
    [
      {
        rule: 'NR-37',
        packageKey: './library/pkg/src/Version.sol',
        message:
          'embeds no version matching /VERSION = "([^"]*)";/; central version is 1.2.3 — run `npm run generate:version`',
      },
    ],
  );
  assert.deepEqual(
    validateGeneratedVersions([_library('1.2.3')], _versions({}), [
      {
        file: versionSol,
        version: '0.0.0',
      },
    ]),
    [],
  );
});

test('readGeneratedVersions reads each present file and skips missing files and unloaded payloads', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-check-'));
  try {
    const pkg = {
      ..._library('1.2.3'),
      directory: join(root, 'library', 'pkg'),
    };
    const orphan: GeneratedVersionFile = {
      ...versionSol,
      packageKey: './elsewhere/pkg',
    };
    assert.deepEqual(readGeneratedVersions([pkg], [versionSol, orphan]), []);
    mkdirSync(join(pkg.directory, 'src'), { recursive: true });
    writeFileSync(join(pkg.directory, 'src', 'Version.sol'), 'string internal constant VERSION = "1.2.3-1";\n');
    assert.deepEqual(readGeneratedVersions([pkg], [versionSol, orphan]), [
      {
        file: versionSol,
        version: '1.2.3-1',
      },
    ]);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('a consumer lockfile must pin each payload at the central version; a versionless link target is not graded', () => {
  const pin = (version: string | undefined, link = false): ConsumerLockPin => ({
    consumerKey: './library/test-consumer/esm',
    lockKey: './library/test-consumer/esm/package-lock.json',
    nodeKey: 'node_modules/@scope/library',
    label: 'node_modules/@scope/library',
    name: '@scope/library',
    versionNodeKey: 'node_modules/@scope/library',
    version,
    link,
    payload: {
      key: './library/pkg',
      name: '@scope/library',
      version: '1.2.3',
      directory: '/workspace/library/pkg',
    },
  });
  const central = _versions({ './library/pkg': '1.2.3' });
  const regenerate = 'run `test-consumer-regenerate-package-lock ./library/test-consumer/esm`';
  assert.deepEqual(validateConsumerLockfileVersions([_library('1.2.3')], central, [pin('1.2.3')]), []);
  assert.deepEqual(validateConsumerLockfileVersions([_library('1.2.3')], central, [pin(undefined, true)]), []);
  assert.deepEqual(validateConsumerLockfileVersions([_library('1.2.3')], central, [pin('1.2.3-1'), pin(undefined)]), [
    {
      rule: 'NR-37',
      packageKey: './library/test-consumer/esm/package-lock.json',
      message: "records 1.2.3-1 for 'node_modules/@scope/library'; central version is 1.2.3 — run `version apply`",
    },
    {
      rule: 'NR-37',
      packageKey: './library/test-consumer/esm/package-lock.json',
      message: `records no version for 'node_modules/@scope/library'; central version is 1.2.3 — ${regenerate}`,
    },
  ]);
  // Attributed to its payload: validating another payload alone reports nothing for this pin.
  assert.deepEqual(validateConsumerLockfileVersions([plugin], central, [pin('1.2.3-1')]), []);
});
