import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { inspectTsconfigPaths } from '../base/checks/tsconfig-paths.ts';
import { parseTestNpmManifest } from './helpers.ts';

test('checks literal paths in owned tsconfigs and skips docs and inventory-excluded directories', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-tsconfig-paths-'));
  try {
    writeJson(join(workspace, 'tsconfig.json'), {
      include: ['./existing.ts', './optional/**/*.ts'],
      exclude: ['./node_modules'],
      files: ['./missing.ts'],
    });
    writeFileSync(join(workspace, 'existing.ts'), '');
    writeJson(join(workspace, 'member', 'tsconfig.json'), { references: [{ path: '../reference' }] });
    writeJson(join(workspace, 'reference', 'tsconfig.json'), {});
    writeJson(join(workspace, 'scripts', 'tsconfig.build.json'), { extends: './missing-base.json' });
    writeJson(join(workspace, 'excluded', 'tsconfig.json'), { files: ['./missing-but-excluded.ts'] });
    writeJson(join(workspace, 'member', 'docs', 'skills', 'tsconfig.json'), { files: ['./missing-in-docs.ts'] });
    writeJson(join(workspace, '.git', 'tsconfig.json'), { files: ['./missing-in-git.ts'] });

    const manifest = parseTestNpmManifest({
      inventory: { exclude: ['./excluded'] },
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './member': { kind: 'shared-helper', name: 'member-dev', private: true, member: true },
        './scripts': { kind: 'non-package', member: false },
      },
    });

    const inspection = inspectTsconfigPaths(workspace, manifest);
    assert.deepEqual(inspection.checkedConfigKeys, [
      './member/tsconfig.json',
      './reference/tsconfig.json',
      './scripts/tsconfig.build.json',
      './tsconfig.json',
    ]);
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-06',
        packageKey: './scripts/tsconfig.build.json',
        message: "'extends' path './missing-base.json' does not exist",
      },
      {
        rule: 'NR-06',
        packageKey: './tsconfig.json',
        message: "'files' path './missing.ts' does not exist",
      },
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test('inspects tsconfigs in non-member cluster roots, root-owned subfolders, and fhevm-npm', () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-tsconfig-paths-'));
  try {
    writeJson(join(workspace, 'hardhat', 'v3', 'tsconfig.json'), { files: ['./missing-cluster.ts'] });
    writeJson(join(workspace, 'scripts', 'tsconfig.json'), { files: ['./missing-script.ts'] });
    writeJson(join(workspace, 'fhevm-npm', 'tsconfig.json'), { files: ['./missing-tool.ts'] });

    const manifest = parseTestNpmManifest({
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './hardhat/v3/plugin': { kind: 'shared-helper', name: 'plugin-dev', private: true, member: true },
      },
    });

    const inspection = inspectTsconfigPaths(workspace, manifest);
    assert.deepEqual(inspection.checkedConfigKeys, [
      './fhevm-npm/tsconfig.json',
      './hardhat/v3/tsconfig.json',
      './scripts/tsconfig.json',
    ]);
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-06',
        packageKey: './fhevm-npm/tsconfig.json',
        message: "'files' path './missing-tool.ts' does not exist",
      },
      {
        rule: 'NR-06',
        packageKey: './hardhat/v3/tsconfig.json',
        message: "'files' path './missing-cluster.ts' does not exist",
      },
      {
        rule: 'NR-06',
        packageKey: './scripts/tsconfig.json',
        message: "'files' path './missing-script.ts' does not exist",
      },
    ]);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}
