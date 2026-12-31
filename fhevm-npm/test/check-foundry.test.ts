import type { NpmManifest } from '../manifest.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectFoundry, parseForgeVersion } from '../base/checks/foundry.ts';
import { parseTestNpmManifest } from './helpers.ts';
import { defined } from '../base/defined.ts';

test('parses the version reported by forge', () => {
  assert.equal(
    parseForgeVersion('forge Version: 1.5.1-stable\nCommit SHA: abc\nBuild Profile: maxperf\n'),
    '1.5.1-stable',
  );
});

test('accepts the centrally pinned Foundry version', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
    });
    assert.equal(inspection.actualVersion, '1.5.1-stable');
    assert.deepEqual(inspection.violations, []);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('reports a version mismatch and package-local pins', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'member', '.foundry-version'), '1.4.0-stable\n');
    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.4.0-stable\n',
    });
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-29',
        packageKey: './member/.foundry-version',
        message: 'remove this file; the central pin is npm-manifest.json#foundry.version',
      },
      {
        rule: 'NR-29',
        packageKey: './npm-manifest.json',
        message:
          "installed forge is '1.4.0-stable'; npm-manifest.json requires '1.5.1-stable' (run 'foundryup --install 1.5.1-stable')",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('checks effective Forge fmt settings against foundry.base.toml', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'foundry.base.toml'), '[fmt]\nline_length = 120\nignore = ["shared"]\n');
    writeFileSync(join(workspace, 'member', 'foundry.toml'), '[profile.default]\nextends = "../foundry.base.toml"\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      // configFile set = the shared base resolved through FOUNDRY_CONFIG; unset = the package itself.
      readForgeConfig: (_directory: string, configFile: string | undefined) =>
        configFile === undefined
          ? {
              fmt: {
                line_length: 120,
                ignore: ['local'],
              },
            }
          : {
              fmt: {
                line_length: 120,
                ignore: ['shared'],
              },
            },
    });
    assert.deepEqual(inspection.fmtPackageKeys, ['./member']);
    assert.deepEqual(inspection.violations, []);

    const drift = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      readForgeConfig: (_directory: string, configFile: string | undefined) =>
        configFile === undefined ? { fmt: { line_length: 100 } } : { fmt: { line_length: 120 } },
    });
    assert.deepEqual(drift.violations, [
      {
        rule: 'NR-30',
        packageKey: './member/foundry.toml',
        message: "effective '[fmt].line_length' is 100; foundry.base.toml requires 120",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test("requires a package declaring 'forge:fmt' to own foundry.toml", () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'member', 'package.json'), '{"scripts":{"forge:fmt":"forge fmt"}}\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
    });
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-30',
        packageKey: './member/package.json',
        message: "package declares 'forge:fmt' but has no 'foundry.toml' in the same directory",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test("forbids 'forge:fmt' in a published package", () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'member', 'package.json'), '{"scripts":{"forge:fmt":"forge fmt"}}\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable', 'published'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
    });
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-03',
        packageKey: './member/package.json',
        message: "published package must not declare 'forge:fmt'; the script and foundry.toml belong on its dev owner",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test("forbids 'forge:lint' in a published package", () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'member', 'package.json'), '{"scripts":{"forge:lint":"forge lint"}}\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable', 'published'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
    });
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-03',
        packageKey: './member/package.json',
        message: "published package must not declare 'forge:lint'; the script and foundry.toml belong on its dev owner",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('requires foundry.toml to explicitly extend the workspace base', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'foundry.base.toml'), '[fmt]\nline_length = 120\n');
    writeFileSync(join(workspace, 'member', 'foundry.toml'), '[profile.default]\nsrc = "src"\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      readForgeConfig: (_directory: string, configFile: string | undefined) =>
        configFile === undefined ? { fmt: { line_length: 120 } } : { fmt: { line_length: 120 } },
    });
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-30',
        packageKey: './member/foundry.toml',
        message: "must set '[profile.default].extends' to the workspace 'foundry.base.toml'",
      },
    ]);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('a standalone project restates the policy inline instead of extending: copied out of the tree, it has no base', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'foundry.base.toml'), '[fmt]\nline_length = 120\n');
    writeFileSync(
      join(workspace, 'member', 'foundry.toml'),
      '[profile.default]\nsrc = "src"\n[fmt]\nline_length = 120\n',
    );

    const agreeing = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable', 'standalone'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      readForgeConfig: () => ({ fmt: { line_length: 120 } }),
    });
    assert.deepEqual(agreeing.violations, [], 'no extends demanded of a standalone project');

    // The exemption is from `extends`, not from the policy: a value that drifts is still a violation.
    const drifting = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable', 'standalone'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      readForgeConfig: (_directory: string, configFile: string | undefined) =>
        configFile === undefined ? { fmt: { line_length: 100 } } : { fmt: { line_length: 120 } },
    });
    assert.equal(drifting.violations.length, 1);
    assert.match(defined(drifting.violations[0]).message, /line_length/);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('ignores the per-package [fmt].ignore rather than demanding it match the shared file', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'foundry.base.toml'), '[fmt]\nline_length = 120\n');
    writeFileSync(join(workspace, 'member', 'foundry.toml'), '[profile.default]\nextends = "../foundry.base.toml"\n');

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
      readForgeConfig: (_directory: string, configFile: string | undefined) =>
        configFile === undefined
          ? {
              fmt: {
                line_length: 120,
                ignore: ['pkg/src/contracts'],
              },
            }
          : {
              fmt: {
                line_length: 120,
                ignore: [],
              },
            },
    });
    assert.deepEqual(inspection.violations, []);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

test('ignores foundry.toml in a published package: it ships outside the workspace, and its dev owner owns formatting', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-foundry-'));
  try {
    mkdirSync(join(workspace, 'member'), { recursive: true });
    writeFileSync(join(workspace, 'foundry.base.toml'), '[fmt]\nline_length = 120\n');
    writeFileSync(
      join(workspace, 'member', 'foundry.toml'),
      '[profile.default]\nsrc = "src"\nlibs = []\nremappings = ["@member/=src/"]\n',
    );

    const inspection = inspectFoundry({
      workspaceRoot: workspace,
      manifest: _manifest('1.5.1-stable', 'published'),
      readForgeVersion: () => 'forge Version: 1.5.1-stable\n',
    });
    assert.deepEqual(inspection.fmtPackageKeys, []);
    assert.deepEqual(inspection.violations, []);
  } finally {
    rmSync(workspace, {
      recursive: true,
      force: true,
    });
  }
});

function _manifest(
  version: string,
  memberKind: 'shared-helper' | 'published' | 'standalone' = 'shared-helper',
): NpmManifest {
  return parseTestNpmManifest({
    foundry: { version },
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
      './member': {
        kind: memberKind,
        name: memberKind === 'published' ? 'member' : 'member-dev',
        ...(memberKind === 'published' ? {} : { private: true }),
        member: memberKind !== 'standalone',
      },
    },
  });
}
