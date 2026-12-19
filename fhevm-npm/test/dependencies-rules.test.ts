import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import {
  decideDepsr01,
  decideDepsr02,
  decideDepsr03,
  decideDepsr04,
  decideDepsr05,
} from '../base/checks/dependencies-rules.ts';

function withTempWorkspace(run: (workspaceRoot: string) => void): void {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-dependencies-rules-'));
  try {
    execFileSync('git', ['init', '--quiet', workspaceRoot]);
    run(workspaceRoot);
  } finally {
    rmSync(workspaceRoot, { recursive: true, force: true });
  }
}

function writeFile(root: string, relPath: string, content: string): void {
  const target = join(root, relPath);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content, 'utf8');
}

function writeJson(root: string, relPath: string, value: unknown): void {
  writeFile(root, relPath, `${JSON.stringify(value, null, 2)}\n`);
}

test('decideDepsr01: reports DEPSR-01.3 undecided (DEPSI-02) while .1 and .2 are CEL', () => {
  const result = decideDepsr01();
  assert.deepEqual(result.violations, []);
  assert.ok(result.undecided.some((u) => u.includes('DEPSR-01.3')));
});

test('decideDepsr02: tags undeclared source import as DEPSR-02.1 and reports .2 undecided', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['helper'] });
    writeJson(root, 'helper/package.json', { name: '@zama/helper', private: true, type: 'module' });
    writeFile(root, 'helper/src/index.ts', "import { foo } from 'undeclared-pkg';\nexport const x = foo;\n");

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideDepsr02(root, manifest);
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-02.1'));
    assert.ok(result.undecided.some((u) => u.includes('DEPSR-02.2')));
  });
});

test('decideDepsr03: tags stale lockfile pin and resolved mismatch as DEPSR-03.2 (manifest pins are CEL)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', {
      name: 'root',
      private: true,
      devDependencies: { '@scope/pkg': '^1.2.2' },
    });
    writeJson(root, 'package-lock.json', {
      lockfileVersion: 3,
      packages: {
        '': { devDependencies: { '@scope/pkg': '^1.2.0' } },
        'node_modules/@scope/pkg': { version: '1.2.5' },
      },
    });

    const manifest: NpmManifest = {
      packageJson: {},
      dependencies: { forbidden: [], pinned: { '@scope/pkg': '^1.2.2' } },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
      },
    };

    const result = decideDepsr03(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-03.2'));
  });
});

test('decideDepsr04: tags private root-pin divergence as DEPSR-04.1 (.2, .3, .4 are CEL)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', {
      name: 'root',
      private: true,
      workspaces: ['helper'],
      devDependencies: { ethers: '6.17.0' },
    });
    writeJson(root, 'helper/package.json', {
      name: '@zama/helper',
      private: true,
      dependencies: { ethers: '^6.17.0' },
    });
    writeFile(root, 'helper/src/index.ts', "import 'ethers';\n");

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideDepsr04(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-04.1'));
  });
});

test('decideDepsr05: tags group placement (.1), sibling range mismatch (.2), and dependency order (.3)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', {
      name: 'root',
      private: true,
      workspaces: ['a', 'b', 'c'],
      devDependencies: { hardhat: '^2.29.1' },
    });
    writeJson(root, 'a/package.json', {
      name: '@zama/a',
      private: true,
      devDependencies: { z: '^1.0.0', hardhat: '^2.29.1' },
    });
    writeJson(root, 'b/package.json', {
      name: '@zama/b',
      private: true,
      devDependencies: { hardhat: '^2.28.0' },
    });
    writeJson(root, 'c/package.json', {
      name: '@zama/c',
      private: true,
      devDependencies: { hardhat: '^3.0.0' },
    });

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './a': { kind: 'internal-consumer', type: 'esm', browser: false, member: true, dependencyGroup: 'hh2' },
        './b': { kind: 'internal-consumer', type: 'esm', browser: false, member: true, dependencyGroup: 'hh2' },
        './c': { kind: 'internal-consumer', type: 'esm', browser: false, member: true, dependencyGroup: 'hh3' },
      },
    };

    const result = decideDepsr05(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-05.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-05.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'DEPSR-05.3'));
  });
});
