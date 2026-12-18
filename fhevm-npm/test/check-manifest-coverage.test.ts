import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  discoverPackageKeys,
  inspectInventory,
  validateInventoryPaths,
  validateInventorySets,
} from '../base/checks/inventory.ts';
import { parseTestNpmManifest } from './helpers.ts';

test('manifest coverage excludes configured trees and the autonomous validator package', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-inventory-'));
  try {
    execFileSync('git', ['init', '--quiet', workspace]);
    writePackageJson(workspace);
    writePackageJson(join(workspace, 'tracked'));
    writePackageJson(join(workspace, 'deleted'));
    writePackageJson(join(workspace, 'untracked'));
    writePackageJson(join(workspace, 'ignored'));
    writePackageJson(join(workspace, 'standalone'));
    writePackageJson(join(workspace, 'validator'));
    writePackageJson(join(workspace, 'validator', 'fixture'));
    writePackageJson(join(workspace, 'excluded'));
    writePackageJson(join(workspace, 'excluded', 'nested'));
    writeFileSync(join(workspace, '.gitignore'), 'ignored/\nstandalone/\n');
    execFileSync('git', ['-C', workspace, 'add', 'tracked/package.json', 'deleted/package.json']);
    rmSync(join(workspace, 'deleted/package.json'));

    const manifest = parseTestNpmManifest({
      inventory: { exclude: ['./excluded'] },
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './standalone': { kind: 'standalone', name: 'consumer', member: false },
      },
    });
    assert.deepEqual(discoverPackageKeys(workspace, manifest, [join(workspace, 'validator')]), [
      '.',
      './standalone',
      './tracked',
      './untracked',
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('manifest coverage keeps a package whose path git quotes: a non-ASCII character, a quote, a backslash', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-inventory-quoted-'));
  try {
    execFileSync('git', ['init', '--quiet', workspace]);
    writePackageJson(workspace);
    writePackageJson(join(workspace, 'café'));
    writePackageJson(join(workspace, 'say"hi'));
    writePackageJson(join(workspace, 'back\\slash'));
    execFileSync('git', ['-C', workspace, 'add', 'café/package.json']);

    const manifest = parseTestNpmManifest({
      packageJson: {
        published: {
          required: ['name', 'version'],
          excluded: ['private'],
        },
      },
      packages: {
        '.': {
          kind: 'workspace-root',
          name: 'workspace',
          private: true,
          member: false,
        },
      },
    });

    assert.deepEqual(discoverPackageKeys(workspace, manifest, []), ['.', './back\\slash', './café', './say"hi']);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('manifest coverage reports a packages key written twice, which JSON.parse merges into one', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-inventory-duplicate-'));
  try {
    execFileSync('git', ['init', '--quiet', workspace]);
    writePackageJson(workspace);
    writePackageJson(join(workspace, 'standalone'));

    const root = '{ "kind": "workspace-root", "name": "workspace", "private": true, "member": false }';
    const standalone = '{ "kind": "standalone", "name": "consumer", "member": false }';
    const text = [
      '{',
      '  "packageJson": { "published": { "required": ["name", "version"], "excluded": ["private"] } },',
      '  "packages": {',
      `    ".": ${root},`,
      `    "./standalone": ${standalone},`,
      `    "./standalone": ${standalone}`,
      '  }',
      '}',
      '',
    ].join('\n');
    writeFileSync(join(workspace, 'npm-manifest.json'), text);

    const manifest = parseTestNpmManifest(JSON.parse(text) as Parameters<typeof parseTestNpmManifest>[0]);
    assert.deepEqual(inspectInventory(workspace, manifest).violations, [
      {
        rule: 'NR-71',
        subRule: 'TOPOR-01.2',
        packageKey: './npm-manifest.json',
        message: "key './standalone' is written 2 times in packages",
      },
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('reports both missing and stale inventory entries', () => {
  const manifest = parseTestNpmManifest({
    packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './stale': { kind: 'non-package', member: false },
    },
  });
  assert.deepEqual(validateInventorySets(manifest, ['.', './missing']), [
    {
      rule: 'NR-72',
      subRule: 'TOPOR-01.2',
      packageKey: './missing/package.json',
      message: 'source package.json is missing from npm-manifest.json',
    },
    {
      rule: 'NR-72',
      subRule: 'TOPOR-01.2',
      packageKey: './npm-manifest.json',
      message: "entry './stale' has no discoverable source package.json",
    },
  ]);
});

test('rejects a manifest package directory symlink escaping the workspace', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-paths-'));
  const workspace = join(root, 'sdk');
  const outside = join(root, 'outside');
  try {
    mkdirSync(workspace);
    mkdirSync(outside);
    writePackageJson(workspace);
    writePackageJson(outside);
    symlinkSync(outside, join(workspace, 'escaped'), 'dir');
    const manifest = parseTestNpmManifest({
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './escaped': { kind: 'non-package', member: false },
      },
    });

    const violations = validateInventoryPaths({
      workspaceRoot: workspace,
      manifest,
    });
    assert.equal(violations.length, 1);
    assert.equal(violations[0]?.rule, 'NR-73');
    assert.equal(violations[0]?.packageKey, './escaped');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects a tarballs.relPath symlink escaping the workspace', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-paths-tarballs-'));
  const workspace = join(root, 'sdk');
  const outside = join(root, 'outside');
  try {
    mkdirSync(workspace);
    mkdirSync(outside);
    writePackageJson(workspace);
    symlinkSync(outside, join(workspace, 'tarballs'), 'dir');
    const manifest = parseTestNpmManifest({
      tarballs: {
        relPath: './tarballs',
      },
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      },
    });

    const violations = validateInventoryPaths({
      workspaceRoot: workspace,
      manifest,
    });
    assert.equal(violations.length, 1);
    assert.equal(violations[0]?.rule, 'NR-73');
    assert.equal(violations[0]?.packageKey, '.');
    assert.match(violations[0]?.message ?? '', /^'tarballs.relPath' resolves outside /);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('resolves a string vendored source from the workspace root, also in a subfolder of the repository', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-paths-vendored-'));
  const workspace = join(root, 'sdk');
  const outside = join(root, 'outside');
  try {
    mkdirSync(join(workspace, 'lib'), { recursive: true });
    mkdirSync(outside);
    writePackageJson(workspace);
    writePackageJson(join(workspace, 'lib'));
    symlinkSync(outside, join(workspace, 'shared'), 'dir');
    const manifest = parseTestNpmManifest({
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './lib': {
          kind: 'published',
          name: 'lib',
          member: false,
          vendored: [
            {
              relPath: './src/local',
              files: ['a.ts'],
              source: './shared',
              reason: 'dev-package',
            },
          ],
        },
      },
    });

    const violations = validateInventoryPaths({
      workspaceRoot: workspace,
      manifest,
    });
    assert.equal(violations.length, 1);
    assert.equal(violations[0]?.rule, 'NR-73');
    assert.equal(violations[0]?.packageKey, './lib');
    assert.match(violations[0]?.message ?? '', /^'vendored\[0\]\.source' resolves outside /);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function writePackageJson(directory: string): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'package.json'), '{}\n');
}
