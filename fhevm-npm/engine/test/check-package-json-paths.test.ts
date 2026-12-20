import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { inspectPackageJsonPaths } from '../base/checks/package-json-paths.ts';
import type { LoadedPackage } from '../base/npm.ts';

test('checks exact and wildcard package.json entrypoint paths recursively', () => {
  const directory = mkdtempSync(join(tmpdir(), 'fhevm-npm-package-json-paths-'));
  try {
    mkdirSync(join(directory, 'src'));
    writeFileSync(join(directory, 'index.js'), '');
    const pkg: LoadedPackage = {
      key: './library',
      directory,
      inventory: { kind: 'published', type: 'dual', browser: false, name: '@scope/library', member: true },
      packageJson: {
        main: './index.js',
        module: './missing.mjs',
        exports: {
          '.': { import: './index.js', types: './missing.d.ts' },
          './feature/*': './src/*',
        },
        imports: {
          '#external': 'some-package',
          '#local': ['./missing-local.js', null],
        },
      },
    };

    const inspection = inspectPackageJsonPaths([pkg]);
    assert.deepEqual(inspection.violations, [
      {
        rule: 'NR-07',
        packageKey: './library/package.json',
        message: "'module' target './missing.mjs' does not exist",
        subRule: 'PKGFR-01.1',
      },
      {
        rule: 'NR-07',
        packageKey: './library/package.json',
        message: `'exports["."]["types"]' target './missing.d.ts' does not exist`,
        subRule: 'PKGFR-01.1',
      },
      {
        rule: 'NR-07',
        packageKey: './library/package.json',
        message: `'imports["#local"][0]' target './missing-local.js' does not exist`,
        subRule: 'PKGFR-01.1',
      },
    ]);
    assert.deepEqual(inspection.successfulClaims, [
      './library [main] ./index.js',
      './library [exports["."]["import"]] ./index.js',
      './library [exports["./feature/*"]] ./src/*',
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('PKGFI-01 & PKGFI-02: wildcard folder must be a directory, and bin/browser/typesVersions/slash-imports are checked', () => {
  const directory = mkdtempSync(join(tmpdir(), 'fhevm-npm-package-json-paths-extra-'));
  try {
    writeFileSync(join(directory, 'package.json'), '{}');
    const pkg: LoadedPackage = {
      key: './library',
      directory,
      inventory: { kind: 'published', type: 'esm', browser: false, name: '@scope/library', member: true },
      packageJson: {
        bin: './missing-bin.js',
        browser: './missing-browser.js',
        typesVersions: { '*': { 'a/*': ['./missing-types/*'] } },
        exports: { './x': './package.json/x*' },
        imports: { '#abs': '/etc/missing' },
      } as LoadedPackage['packageJson'],
    };

    const inspection = inspectPackageJsonPaths([pkg]);
    const messages = inspection.violations.map((v) => `${v.subRule}:${v.message}`);
    assert.ok(messages.some((m) => m.includes("PKGFR-01.2:'exports[\"./x\"]' target './package.json/x*' has a missing wildcard directory")));
    assert.ok(messages.some((m) => m.includes("PKGFR-01.1:'bin' target './missing-bin.js' does not exist")));
    assert.ok(messages.some((m) => m.includes("PKGFR-01.1:'browser' target './missing-browser.js' does not exist")));
    assert.ok(messages.some((m) => m.includes("PKGFR-01.2:'typesVersions[\"*\"][\"a/*\"][0]' target './missing-types/*' has a missing wildcard directory")));
    assert.ok(messages.some((m) => m.includes("PKGFR-01.1:'imports[\"#abs\"]' target '/etc/missing' does not exist")));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
