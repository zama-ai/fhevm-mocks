import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  type InstallationLock,
  type GeneratedVersionFile,
  inspectVersions,
  readGeneratedVersions,
  readInstallationLocks,
  validateConsumerLockfileVersions,
  validateGeneratedVersions,
  validateLockfileMemberVersions,
  previousGenerationFolders,
  validatePackageVersions,
} from '../base/version-check.ts';
import type { ConsumerLockPin } from '../base/checks/consumer-lockfiles.ts';
import type { VersionsFile } from '../base/versions.ts';
import { packageDirectory } from '../base/paths.ts';
import { loadNpmManifest } from '../manifest.ts';
import { loadedPackage, parseTestNpmManifest } from './helpers.ts';

const versions = (packages: Record<string, string>): VersionsFile => ({
  $schema: './fhevm-npm/schemas/versions.schema.json',
  schemaVersion: 1,
  packages,
});

const library = (version: string) =>
  loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true },
    {
      name: '@scope/library',
      version,
    },
  );
const plugin = loadedPackage(
  './cluster/plugin/pkg',
  { kind: 'published', name: '@scope/plugin', member: true, memberOf: './cluster' },
  { name: '@scope/plugin', version: '0.4.2' },
);

test('a package.json version must equal the central one; payloads the file lacks are not compared here', () => {
  const central = versions({ './library/pkg': '1.2.3' });
  assert.deepEqual(validatePackageVersions([library('1.2.3'), plugin], central), []);
  assert.deepEqual(validatePackageVersions([library('1.2.4'), plugin], central), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.1',
      packageKey: './library/pkg/package.json',
      message: 'package.json has 1.2.4; central version is 1.2.3 — run `version apply`',
    },
  ]);
});

test('every lockfile entry resolving to a payload directory must record the central version', () => {
  // The sdk root lists the library as a member; the cluster root links it cross-root by relative path.
  const locks: InstallationLock[] = [
    { rootKey: '.', rootDirectory: '/workspace', entries: { '': {}, 'library/pkg': { version: '1.2.3' } } },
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
  const central = versions({ './library/pkg': '1.2.3', './cluster/plugin/pkg': '0.4.2' });
  assert.deepEqual(validateLockfileMemberVersions([library('1.2.3'), plugin], central, locks), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.2',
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
      JSON.stringify({ packages: { '': {}, 'library/pkg': { version: '1.2.3' } } }),
    );
    const locks = readInstallationLocks(root, [library('1.2.3'), plugin]);
    assert.deepEqual(
      locks.map((lock) => [lock.rootKey, Object.keys(lock.entries)]),
      [['.', ['', 'library/pkg']]],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const versionSol: GeneratedVersionFile = {
  packageKey: './library/pkg',
  path: 'src/Version.sol',
  pattern: /VERSION = "([^"]*)";/,
  regenerate: '`npm run generate:version`',
};

test('a generated version file must embed the central version; payloads the file lacks are not compared', () => {
  const central = versions({ './library/pkg': '1.2.3' });
  assert.deepEqual(
    validateGeneratedVersions([library('1.2.3')], central, [{ file: versionSol, version: '1.2.3' }]),
    [],
  );
  assert.deepEqual(validateGeneratedVersions([library('1.2.3')], central, [{ file: versionSol, version: '1.2.3-1' }]), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.3',
      packageKey: './library/pkg/src/Version.sol',
      message: 'embeds 1.2.3-1; central version is 1.2.3 — run `version apply`',
    },
  ]);
  assert.deepEqual(validateGeneratedVersions([library('1.2.3')], central, [{ file: versionSol, version: undefined }]), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.3',
      packageKey: './library/pkg/src/Version.sol',
      message:
        'embeds no version matching /VERSION = "([^"]*)";/; central version is 1.2.3 — run `npm run generate:version`',
    },
  ]);
  assert.deepEqual(
    validateGeneratedVersions([library('1.2.3')], versions({}), [{ file: versionSol, version: '0.0.0' }]),
    [],
  );
});

test('readGeneratedVersions reads each present file and skips missing files and unloaded payloads', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-check-'));
  try {
    const pkg = { ...library('1.2.3'), directory: join(root, 'library', 'pkg') };
    const orphan: GeneratedVersionFile = { ...versionSol, packageKey: './elsewhere/pkg' };
    assert.deepEqual(readGeneratedVersions([pkg], [versionSol, orphan]), []);
    mkdirSync(join(pkg.directory, 'src'), { recursive: true });
    writeFileSync(join(pkg.directory, 'src', 'Version.sol'), 'string internal constant VERSION = "1.2.3-1";\n');
    assert.deepEqual(readGeneratedVersions([pkg], [versionSol, orphan]), [{ file: versionSol, version: '1.2.3-1' }]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a consumer lockfile must pin each payload at the central version, a link pin through its target (VERSR-02.4)', () => {
  const pin = (version: string | undefined, link = false): ConsumerLockPin => ({
    consumerKey: './library/test-consumer/esm',
    lockKey: './library/test-consumer/esm/package-lock.json',
    nodeKey: 'node_modules/@scope/library',
    label: 'node_modules/@scope/library',
    name: '@scope/library',
    versionNodeKey: 'node_modules/@scope/library',
    version,
    link,
    payload: { key: './library/pkg', name: '@scope/library', version: '1.2.3', directory: '/workspace/library/pkg' },
  });
  const central = versions({ './library/pkg': '1.2.3' });
  const regenerate = 'run `test-consumer-regenerate-package-lock ./library/test-consumer/esm`';
  assert.deepEqual(validateConsumerLockfileVersions([library('1.2.3')], central, [pin('1.2.3')]), []);
  assert.deepEqual(validateConsumerLockfileVersions([library('1.2.3')], central, [pin(undefined, true)]), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.4',
      packageKey: './library/test-consumer/esm/package-lock.json',
      message: `records no version for 'node_modules/@scope/library'; central version is 1.2.3 — ${regenerate}`,
    },
  ]);
  assert.deepEqual(validateConsumerLockfileVersions([library('1.2.3')], central, [pin('1.2.3-1'), pin(undefined)]), [
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.4',
      packageKey: './library/test-consumer/esm/package-lock.json',
      message: "records 1.2.3-1 for 'node_modules/@scope/library'; central version is 1.2.3 — run `version apply`",
    },
    {
      rule: 'VERSR-02',
      subRule: 'VERSR-02.4',
      packageKey: './library/test-consumer/esm/package-lock.json',
      message: `records no version for 'node_modules/@scope/library'; central version is 1.2.3 — ${regenerate}`,
    },
  ]);
  // Attributed to its payload: validating another payload alone reports nothing for this pin.
  assert.deepEqual(validateConsumerLockfileVersions([plugin], central, [pin('1.2.3-1')]), []);
});

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..', '..');
const SOURCE_MANIFEST = loadNpmManifest(join(SOURCE_WORKSPACE, 'npm-manifest.json'));

/** versions.json, and the package.json and package-lock.json of every manifest entry, copied from the real tree. */
function copyRealVersionTree(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-check-'));
  cpSync(join(SOURCE_WORKSPACE, 'versions.json'), join(workspace, 'versions.json'));
  for (const key of Object.keys(SOURCE_MANIFEST.packages)) {
    for (const file of ['package.json', 'package-lock.json']) {
      const source = join(packageDirectory(SOURCE_WORKSPACE, key), file);
      if (!existsSync(source)) continue;
      const target = join(packageDirectory(workspace, key), file);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(source, target);
    }
  }
  return workspace;
}

type Lock = { packages: Record<string, Record<string, unknown>> };
const editLock = (file: string, edit: (lock: Lock) => void) => {
  const lock = JSON.parse(readFileSync(file, 'utf8')) as Lock;
  edit(lock);
  writeFileSync(file, JSON.stringify(lock, null, 2));
};

test('VERSR-02.2: a lock entry of a payload folder with no version is reported, in the real tree', () => {
  const workspace = copyRealVersionTree();
  try {
    assert.deepEqual(inspectVersions(workspace, SOURCE_MANIFEST).violations, []);
    editLock(join(workspace, 'hardhat', 'v3', 'package-lock.json'), (lock) => {
      delete lock.packages['plugin/pkg']?.['version'];
    });
    const central = (JSON.parse(readFileSync(join(workspace, 'versions.json'), 'utf8')) as VersionsFile).packages[
      './hardhat/v3/plugin/pkg'
    ];
    assert.deepEqual(
      inspectVersions(workspace, SOURCE_MANIFEST).violations.map((violation) => violation.message),
      [`records no version for 'plugin/pkg'; central version is ${central} — run \`version apply\``],
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02.4: a link pin whose target records no version is reported, in the real tree', () => {
  const workspace = copyRealVersionTree();
  try {
    editLock(join(workspace, 'hardhat', 'v3', 'plugin', 'test-consumer', 'esm', 'package-lock.json'), (lock) => {
      const node = 'node_modules/@fhevm/hardhat-plugin-v3';
      const { version: _version, resolved: _resolved, ...target } = lock.packages[node] ?? {};
      lock.packages[node] = { resolved: '../../pkg', link: true };
      lock.packages['../../pkg'] = target;
    });
    const messages = inspectVersions(workspace, SOURCE_MANIFEST).violations.map((violation) => violation.message);
    assert.equal(messages.length, 1);
    assert.match(
      messages[0] ?? '',
      /^records no version for 'node_modules\/@fhevm\/hardhat-plugin-v3 → \.\.\/\.\.\/pkg'/,
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02.3: a generated element with a versionPattern is a generated version file, though the code list lacks it', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-version-pattern-'));
  try {
    const base = library('1.2.3');
    const pkg = {
      ...base,
      directory: join(root, 'library', 'pkg'),
      inventory: {
        ...base.inventory,
        generated: [
          { relPath: './src/Other.sol', by: 'cd library && npm run generate:other' },
          {
            relPath: './src/Version.sol',
            by: 'cd library && npm run generate:version',
            versionPattern: 'VERSION = "([^"]*)";',
          },
        ],
      },
    };
    mkdirSync(join(pkg.directory, 'src'), { recursive: true });
    writeFileSync(join(pkg.directory, 'src', 'Version.sol'), 'string internal constant VERSION = "1.2.3-1";\n');

    assert.deepEqual(readGeneratedVersions([pkg]), [
      {
        file: {
          packageKey: './library/pkg',
          path: 'src/Version.sol',
          pattern: /VERSION = "([^"]*)";/,
          regenerate: '`cd library && npm run generate:version`',
        },
        version: '1.2.3-1',
      },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('VERSR-02.3: a versionPattern must compile and capture the version as group 1', () => {
  const manifest = (versionPattern: string) =>
    parseTestNpmManifest({
      tarballs: { relPath: './tarballs' },
      packageJson: { published: { required: [], excluded: [] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './library/pkg': {
          kind: 'published',
          name: '@scope/library',
          member: false,
          generated: [{ relPath: './src/Version.sol', by: 'npm run generate:version', versionPattern }],
        },
      },
    });

  assert.doesNotThrow(() => manifest('VERSION = "([^"]*)";'));
  assert.throws(
    () => manifest('VERSION = "[^"]*";'),
    /must capture the version as group 1\n.*generated\[0\]\.versionPattern/,
  );
  assert.throws(
    () => manifest('VERSION = "([^"]*";'),
    /is not a regular expression: .*\n.*generated\[0\]\.versionPattern/,
  );
});

test('VERSR-02.3: in the real tree, the manifest declares the version file of the forge library, and a stale one is reported', () => {
  const workspace = copyRealVersionTree();
  try {
    const file = join(workspace, 'foundry', 'forge-fhevm-std', 'pkg', 'src', 'StdFhevmVersion.sol');
    cpSync(join(SOURCE_WORKSPACE, 'foundry', 'forge-fhevm-std', 'pkg', 'src', 'StdFhevmVersion.sol'), file);
    assert.deepEqual(inspectVersions(workspace, SOURCE_MANIFEST).violations, []);
    writeFileSync(file, readFileSync(file, 'utf8').replace(/VERSION = "[^"]*";/, 'VERSION = "0.0.1";'));

    const central = JSON.parse(readFileSync(join(workspace, 'versions.json'), 'utf8')).packages[
      './foundry/forge-fhevm-std/pkg'
    ] as string;
    assert.deepEqual(
      inspectVersions(workspace, SOURCE_MANIFEST).violations.map((violation) => [
        violation.packageKey,
        violation.message,
      ]),
      [
        [
          './foundry/forge-fhevm-std/pkg/src/StdFhevmVersion.sol',
          `embeds 0.0.1; central version is ${central} — run \`version apply\``,
        ],
      ],
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('VERSR-02.1: in a previous generation, the finding names the versions.json edit, not version apply (VERSI-08)', () => {
  const workspace = join(import.meta.dirname, '..', '..', '..');
  const manifest = loadNpmManifest(join(workspace, 'npm-manifest.json'));
  const frozen = loadedPackage(
    './host-contracts-cleartext/v13/pkg',
    { kind: 'published', name: '@scope/frozen', member: true },
    { name: '@scope/frozen', version: '0.13.1' },
  );
  const central = versions({ './host-contracts-cleartext/v13/pkg': '0.13.2' });
  const [violation] = validatePackageVersions([frozen], central, previousGenerationFolders(manifest));
  assert.match(
    violation?.message ?? '',
    /a previous generation: set its versions\.json value to 0\.13\.1, its package\.json version/,
  );
  assert.doesNotMatch(violation?.message ?? '', /version apply/);
});
