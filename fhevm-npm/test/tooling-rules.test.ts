import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import type { NpmManifest } from '../manifest.ts';
import {
  decideToolr01,
  decideToolr02,
  decideToolr03,
  decideToolr04,
  decideToolr05,
  decideToolr06,
} from '../base/checks/tooling-rules.ts';

function withTempWorkspace(run: (workspaceRoot: string) => void): void {
  const workspaceRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-tooling-rules-'));
  try {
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

test('decideToolr01: tags tsconfig-paths as TOOLR-01.1 and tsc-mode as TOOLR-01.2', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['helper'] });
    writeJson(root, 'helper/package.json', {
      name: '@zama/helper',
      private: true,
      scripts: { lint: 'tsc -p ./tsconfig.json --noEmit' },
    });
    writeJson(root, 'helper/tsconfig.json', {
      files: [],
      references: [{ path: './tsconfig.missing.json' }],
    });

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideToolr01(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-01.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-01.2'));
  });
});

test('decideToolr02: tags foundry version (.1), forge scripts (.2), extends (.3), and effective fmt (.4)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['pkg-dev'] });
    writeFile(root, 'foundry.base.toml', '[fmt]\nline_length = 120\n');
    writeJson(root, 'pkg-dev/package.json', {
      name: '@zama/pkg-dev',
      private: true,
      scripts: {
        clean: 'rm -rf out',
        compile: 'echo compile',
        fmt: 'echo fmt',
        'fmt:check': 'echo fmt',
        lint: 'echo lint',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
      },
    });
    writeFile(root, 'pkg-dev/src/Contract.sol', 'pragma solidity ^0.8.24;\ncontract C {}\n');
    writeFile(root, 'pkg-dev/foundry.toml', '[profile.default]\nsrc = "src"\n');
    writeFile(root, 'pkg-dev/.foundry-version', '1.5.1-stable\n');

    const manifest: NpmManifest = {
      packageJson: {},
      foundry: { version: '1.5.1-stable' },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './pkg-dev': { kind: 'dev', type: 'esm', browser: false, member: true, publishedRelPath: './pkg-dev/pkg' },
      },
    };

    const readForgeVersion = (): string => 'forge Version: 1.4.0-stable\n';
    const readForgeConfig = (_dir: string, configFile?: string) => ({
      fmt: { line_length: configFile !== undefined ? 120 : 80 },
    });

    const result = decideToolr02(root, manifest, readForgeVersion, readForgeConfig);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-02.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-02.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-02.3'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-02.4'));
  });
});

test('decideToolr02: tags workflow foundry-toolchain version mismatch as TOOLR-02.1', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: [] });
    writeFile(
      root,
      '.github/workflows/release.yml',
      [
        'name: release',
        'jobs:',
        '  release:',
        '    steps:',
        '      - name: Install Foundry',
        '        uses: foundry-rs/foundry-toolchain@908c540300062bd5a7e473851cdb4282204cee09',
        '        with:',
        '          version: v1.4.0',
        '',
      ].join('\n'),
    );

    const manifest: NpmManifest = {
      packageJson: {},
      foundry: { version: '1.5.1-v1.5.1' },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
      },
    };

    const result = decideToolr02(root, manifest, () => 'forge Version: 1.5.1-v1.5.1\n');
    assert.deepEqual(result.undecided, []);
    assert.deepEqual(
      result.violations.map((v) => [v.subRule, v.packageKey]),
      [['TOOLR-02.1', './.github/workflows/release.yml']],
    );
  });
});

test('decideToolr03: tags fmt reachability (.1), build sweep (.2), generate reachability (.3), and clean artifacts (.4)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['pkg-dev'] });
    writeJson(root, 'pkg-dev/package.json', {
      name: '@zama/pkg-dev',
      private: true,
      scripts: {
        build: 'npm run lint',
        clean: 'rm -rf dist',
        'clean:generated': 'rm -rf out',
        compile: 'echo compile',
        fmt: 'echo done',
        'fmt:check': 'echo done',
        generate: 'echo nothing',
        'generate:exports': 'echo gen',
        lint: 'tsc --noEmit',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
      },
    });

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './pkg-dev': { kind: 'dev', type: 'esm', browser: false, member: true, publishedRelPath: './pkg-dev/pkg' },
      },
    };

    const result = decideToolr03(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-03.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-03.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-03.3'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-03.4'));
  });
});

test('decideToolr03: tags fmt and fmt:check reachability gaps as TOOLR-03.1', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['helper'] });
    writeJson(root, 'helper/package.json', {
      name: '@zama/helper',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        fmt: 'echo done',
        'fmt:check': 'echo done',
        'forge:fmt': 'forge fmt',
        'forge:fmt:check': 'forge fmt --check',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
      },
    });

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideToolr03(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.deepEqual(
      result.violations.map((v) => [v.subRule, v.message]),
      [
        ['TOOLR-03.1', "'fmt' does not reach 'prettier:write'"],
        ['TOOLR-03.1', "'fmt' does not reach 'forge:fmt'"],
        ['TOOLR-03.1', "'fmt:check' does not reach 'prettier:check'"],
        ['TOOLR-03.1', "'fmt:check' does not reach 'forge:fmt:check'"],
      ],
    );
  });
});

test('decideToolr04: tags Prettier sol (.1), Prettier config (.2), containment (.3), ESLint config (.4), layout (.5)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['helper', 'tpl/pkg'] });
    writeFile(root, 'prettier.base.mjs', 'export default {};\n');
    writeFile(root, 'prettier.config.js', "export { default } from './prettier.base.mjs';\n");
    writeFile(root, 'eslint.base.mjs', 'export default [];\n');

    writeJson(root, 'helper/package.json', {
      name: '@zama/helper',
      private: true,
      scripts: {
        lint: 'eslint .',
        'prettier:check': 'prettier --check "**/*.{sol,ts}"',
        'prettier:write': 'prettier --write "**/*.ts"',
      },
    });

    writeJson(root, 'tpl/package.json', { name: '@zama/tpl-dev', private: true, scripts: {} });
    writeJson(root, 'tpl/pkg/package.json', { name: '@zama/tpl', private: true, scripts: {} });
    writeFile(root, 'tpl/pkg/prettier.config.js', "export { default } from '../../prettier.base.mjs';\n");
    writeFile(root, 'group/eslint.shared.mjs', 'export default [{ rules: {} }];\n');

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
        './tpl': { kind: 'internal-consumer', type: 'esm', browser: false, member: true },
        './tpl/pkg': { kind: 'internal-consumer', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideToolr04(root, manifest, ['group/eslint.shared.mjs']);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-04.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-04.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-04.3'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-04.4'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-04.5'));
  });
});

test('decideToolr04: tags indirect Solidity Prettier scripts and prettier.base.mjs Solidity plugin as TOOLR-04.1', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', { name: 'root', private: true, workspaces: ['helper'] });
    writeFile(root, 'prettier.base.mjs', "export default { plugins: ['prettier-plugin-solidity'] };\n");
    writeFile(root, 'prettier.config.js', "export { default } from './prettier.base.mjs'; // shared\n");
    writeFile(root, 'eslint.base.mjs', 'export default [];\n');

    writeJson(root, 'helper/package.json', {
      name: '@zama/helper',
      private: true,
      scripts: {
        lint: 'eslint .',
        'prettier:check': 'npm run prettier:sol',
        'prettier:sol': 'prettier --check "contracts/**/*.sol"',
        'prettier:write': 'prettier --write "**/*.ts"',
      },
    });
    writeFile(root, 'helper/prettier.config.js', "export { default } from '../prettier.base.mjs'; // shared\n");
    writeFile(root, 'helper/eslint.config.js', 'export default [];\n');

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './helper': { kind: 'shared-helper', type: 'esm', browser: false, member: true },
      },
    };

    const result = decideToolr04(root, manifest, []);
    assert.deepEqual(result.undecided, []);
    assert.deepEqual(
      result.violations.map((v) => [v.subRule, v.packageKey]),
      [
        ['TOOLR-04.1', './helper/package.json'],
        ['TOOLR-04.1', './package.json'],
      ],
    );
  });
});

test('decideToolr05: tags Solhint config (.1), package.json (.2), binary (.3), and owned Solidity (.4)', () => {
  withTempWorkspace((root) => {
    writeJson(root, 'package.json', {
      name: 'root',
      private: true,
      devDependencies: { solhint: '1.0.0' },
    });
    writeFile(root, '.solhint.json', '{}\n');
    writeFile(root, 'node_modules/.bin/solhint', '#!/bin/sh\n');
    writeFile(root, 'pkg-dev/foundry.toml', '[profile.default]\n');
    writeFile(root, 'pkg-dev/src/A.sol', '// solhint-disable-next-line\ncontract A {}\n');

    const manifest: NpmManifest = {
      packageJson: {},
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
        './pkg-dev': { kind: 'dev', type: 'esm', browser: false, member: true, publishedRelPath: './pkg-dev/pkg' },
      },
    };

    const result = decideToolr05(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-05.1'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-05.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-05.3'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-05.4'));
  });
});

test('decideToolr06: tags shared/forge-std (.3), current (.4), and previous (.5) (groups .1 and ranges .2 are CEL)', () => {
  withTempWorkspace((root) => {
    writeFile(root, 'common/src/constants.ts', 'export const ANVIL_PORT = 8545;\n');
    writeJson(root, 'foundry/forge-fhevm-std/package.json', {
      name: '@zama/forge-fhevm-std',
      scripts: { 'test:anvil': 'bash ./with-anvil.sh --port 8546 forge test' },
    });
    writeFile(root, 'gen/v13/test/old.test.ts', 'const anvil = startAnvil({ port: 8560 });\n');
    writeFile(root, 'gen/v14/test/cur.test.ts', 'const anvil = startAnvil({ port: 8701 });\n');
    writeJson(root, 'test-ports.config.json', {
      groups: {
        shared: { range: [8545, 8545], ports: { 'anvil-default': 9999 } },
        'foundry/forge-fhevm-std': { range: [8546, 8549], ports: { anvil: 8546 } },
        'gen/v13': { range: [8550, 8599], ports: { old: 8555 } },
        'gen/v14': { range: [8700, 8799], ports: { cur: 8705 } },
        extra: { range: [8800, 8810], ports: { stray: 8800 } },
      },
    });

    const manifest: NpmManifest = {
      packageJson: {},
      generations: {
        gen: { current: './gen/v14', previous: { path: './gen/v13', origin: null } },
      },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, member: false },
      },
    };

    const result = decideToolr06(root, manifest);
    assert.deepEqual(result.undecided, []);
    assert.ok(!result.violations.some((v) => v.subRule === 'TOOLR-06.1'));
    assert.ok(!result.violations.some((v) => v.subRule === 'TOOLR-06.2'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-06.3'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-06.4'));
    assert.ok(result.violations.some((v) => v.subRule === 'TOOLR-06.5'));
  });
});
