import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  prettierTargetsSolidity,
  validateConfigContainment,
  validateEslintConfigs,
  validateEslintLayoutModules,
  validatePrettierConfigs,
  validateScripts,
} from '../base/checks/scripts.ts';
import type { Distribution } from '../manifest.ts';
import { GIT_ONLY_DISTRIBUTION, loadedPackage, NPM_DISTRIBUTION } from './helpers.ts';

test('a published package with no dev owner breaks the one-owner rule, not the vendored check names', () => {
  const published = publishedPackage({ vendored: [vendoredCapability()] });
  const violations = validateScripts(
    [published],
    () => false,
    () => true,
  );
  assert.deepEqual(
    violations.filter((violation) => /dev owners instead of one/.test(violation.message)).map((v) => v.rule),
    ['NR-55'],
  );
});

test('accepts conventional scripts on each resolved test owner', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint && npm run check:vendored-origin',
    'test:consumer': 'node ./test-consumer.ts',
    'check:vendored-origin': 'node ./check-vendored-origin.ts',
  });
  const published = publishedPackage({
    vendored: [vendoredCapability()],
    consumerTests: { cjs: ['./library/test-consumer/cjs'] },
  });
  const standalone = loadedPackage(
    './standalone',
    { kind: 'standalone', name: 'consumer', member: false },
    { name: 'consumer' },
  );

  assert.deepEqual(
    validateScripts(
      [owner, published, consumerFixture('cjs'), standalone],
      () => false,
      () => true,
    ),
    [],
  );
});

test('reports missing scripts and unresolved owners', () => {
  const owner = devOwner({});
  const published = publishedPackage(
    { vendored: [vendoredCapability()], consumerTests: { cjs: ['./library/test-consumer/cjs'] } },
    { 'test:consumer': 'wrong owner' },
  );
  const orphan = loadedPackage(
    './orphan/pkg',
    {
      kind: 'published',
      name: '@scope/orphan',
      member: false,
      distribution: NPM_DISTRIBUTION,
      consumerTests: { cjs: ['./orphan/test-consumer/cjs'] },
    },
    { name: '@scope/orphan' },
  );
  const orphanConsumer = consumerFixture('cjs', './orphan', '@scope/orphan');

  const violations = validateScripts(
    [owner, published, consumerFixture('cjs'), orphan, orphanConsumer],
    () => false,
    () => true,
  );
  // The missing pack:tarball (TOPOR-05.6) and test:consumer on the payload (TOPOR-05.4, 05.7) are CEL rules.
  assert.equal(violations.filter((violation) => violation.rule === 'NR-03').length, 0);
  assert.equal(violations.filter((violation) => violation.rule === 'NR-42').length, 0);
  assert.deepEqual(
    violations.filter((violation) => violation.rule === 'VENDR-01').map((violation) => violation.subRule),
    ['VENDR-01.6'],
  );
  // Which script each missing-script violation names, so a duplicate cannot stand in for a missing one.
  const missingScripts = (rule: string) =>
    violations
      .filter((violation) => violation.rule === rule)
      .map((violation) => `${violation.packageKey} ${/'([^']+)' script/.exec(violation.message)?.[1]}`)
      .sort();
  assert.deepEqual(missingScripts('NR-43'), [
    './library/package.json fmt',
    './library/package.json fmt:check',
    './library/package.json lint',
    './library/package.json prettier:check',
    './library/package.json prettier:write',
  ]);
  assert.deepEqual(missingScripts('NR-43a'), ['./library/package.json compile']);
  assert.deepEqual(missingScripts('NR-43c'), ['./library/package.json clean']);
  assert.equal(violations.filter((violation) => violation.rule === 'NR-47').length, 2);
  assert.equal(violations.filter((violation) => violation.rule === 'NR-54').length, 1);
  assert.equal(violations.filter((violation) => violation.rule === 'NR-55').length, 0);
});

// TOPOR-05.4, 05.6 and 05.7 (no scripts on an npm-distributed payload, pack:tarball of its owner, check:publint and
// test:consumer only on dev) are CEL rules: test/check-cel.test.ts.

test('holds a Git-only payload to the formatting policy: no Solidity in Prettier, Forge scripts on its owner', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
  });
  const published = publishedPackage(
    { distribution: GIT_ONLY_DISTRIBUTION },
    {
      'prettier:check': 'prettier --check "contracts/**/*.sol"',
      'prettier:write': 'prettier --write "contracts/**/*.sol"',
    },
  );

  assert.deepEqual(
    validateScripts([owner, published], (pkg) => pkg.key === published.key),
    [
      {
        rule: 'NR-44',
        packageKey: './library/pkg/package.json',
        message: "'prettier:check' must not target Solidity; use 'forge:fmt:check'",
      },
      {
        rule: 'NR-44',
        packageKey: './library/pkg/package.json',
        message: "'prettier:write' must not target Solidity; use 'forge:fmt'",
      },
      ...['forge:fmt', 'forge:fmt:check', 'forge:lint'].map((script) => ({
        rule: 'forge-scripts',
        packageKey: './library/package.json',
        message: `package must define a non-empty '${script}' script for package './library/pkg' containing Solidity`,
      })),
    ],
  );
});

test('forbids lint and Prettier configs on a dev owner containing only package.json and pkg', () => {
  const owner = loadedPackage(
    './mirror',
    {
      kind: 'dev',
      name: '@scope/mirror-dev',
      private: true,
      member: true,
      publishedRelPath: './mirror/pkg',
    },
    {
      type: 'module',
      scripts: {
        clean: 'rm -rf dist *.tsbuildinfo',
        lint: 'npm run lint --prefix ./pkg',
        'prettier:check': 'npm run prettier:check --prefix ./pkg',
        'prettier:write': 'npm run prettier:write --prefix ./pkg',
      },
    },
  );
  const payload = loadedPackage(
    './mirror/pkg',
    { kind: 'published', name: 'mirror', member: true, distribution: GIT_ONLY_DISTRIBUTION },
    { name: 'mirror', type: 'commonjs' },
  );

  const files = ['eslint.config.js', 'package.json', 'prettier.config.js'];
  const directories = ['pkg'];

  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [owner, payload],
      () => undefined,
      (directory) => (directory === owner.directory ? files : []),
      (directory) => (directory === owner.directory ? directories : []),
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './mirror/package.json',
        message: "source-empty dev owner must not contain Prettier configuration file 'prettier.config.js'",
      },
    ],
  );
  assert.deepEqual(
    validateEslintConfigs(
      [owner, payload],
      (directory) => (directory === owner.directory ? files : []),
      (directory) => (directory === owner.directory ? directories : []),
    ),
    [
      {
        rule: 'NR-46',
        packageKey: './mirror/package.json',
        message: "source-empty dev owner must not contain ESLint configuration file 'eslint.config.js'",
      },
    ],
  );
});

test('requires a consumerTests registration for every module format a payload exposes', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
    'test:consumer': 'node ./test-consumer.ts',
  });
  const published = publishedPackage({}, undefined, {
    type: 'module',
    main: './dist/index.cjs',
    module: './dist/index.js',
    exports: { '.': { import: './dist/index.js', require: './dist/index.cjs' } },
  });

  // A conventional sibling fixture registers NOTHING by existing: it is present here and still unused.
  const violations = validateScripts([owner, published, consumerFixture('cjs'), consumerFixture('esm')]);

  assert.deepEqual(violations, [
    {
      rule: 'NR-54',
      packageKey: './library/pkg/package.json',
      message: 'published package exposes CJS but registers no CJS consumer in npm-manifest.json#consumerTests',
    },
    {
      rule: 'NR-54',
      packageKey: './library/pkg/package.json',
      message: 'published package exposes ESM but registers no ESM consumer in npm-manifest.json#consumerTests',
    },
  ]);
});

test('accepts a manifest-selected consumer instead of a sibling fixture', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'test:consumer': 'node ./consumer.js',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
  });
  const published = publishedPackage({ consumerTests: { cjs: ['./template/pkg'] } });
  const template = loadedPackage(
    './template/pkg',
    {
      kind: 'published',
      name: 'template',
      member: true,
      distribution: GIT_ONLY_DISTRIBUTION,
    },
    {
      name: 'template',
      type: 'commonjs',
      scripts: { test: 'node ./test.js' },
      devDependencies: { '@scope/library': 'file:../../library/pkg' },
    },
  );

  assert.deepEqual(
    validateScripts(
      [owner, published, template],
      () => false,
      () => true,
    ),
    [],
  );
});

test('validates every consumer of a registration array, holding a registered consumer to the fixture rules', () => {
  const owner = devOwner({
    build: 'tsc --build',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'test:consumer': 'node ./consumer.js',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
  });
  const published = publishedPackage(
    { consumerTests: { esm: ['./library/test-consumer/esm', './template/pkg', './missing'] } },
    undefined,
    { type: 'module', exports: { '.': { import: './dist/index.js' } } },
  );
  // Registered, member and internal-consumer: a valid shape, but it forgot `private`.
  const template = loadedPackage(
    './template/pkg',
    { kind: 'internal-consumer', name: 'template', private: true, member: true },
    {
      name: 'template',
      type: 'module',
      scripts: { test: 'node ./test.js' },
      devDependencies: { '@scope/library': 'file:../../library/pkg' },
    },
  );

  const violations = validateScripts(
    [owner, published, consumerFixture('esm'), template],
    () => false,
    () => true,
  );

  assert.deepEqual(
    violations.filter((violation) => violation.rule === 'NR-54'),
    [
      {
        rule: 'NR-54',
        packageKey: './template/pkg/package.json',
        message: 'consumer fixture must set private=true',
      },
      {
        rule: 'NR-54',
        packageKey: './library/pkg/package.json',
        message: "registered ESM consumer './missing' is not a package in npm-manifest.json",
      },
    ],
  );
});

test('validates each format-specific consumer fixture', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
    'test:consumer': 'node ./test-consumer.ts',
  });
  const published = publishedPackage(
    { consumerTests: { cjs: ['./library/test-consumer/cjs'], esm: ['./library/test-consumer/esm'] } },
    undefined,
    {
      type: 'module',
      main: './dist/index.cjs',
      module: './dist/index.js',
      exports: { '.': { import: './dist/index.js', require: './dist/index.cjs' } },
    },
  );
  const invalidCjs = loadedPackage(
    './library/test-consumer/cjs',
    { kind: 'standalone', name: 'library-consumer-cjs', private: true, member: true },
    { name: 'library-consumer-cjs', private: false, type: 'module', scripts: {} },
  );

  const violations = validateScripts(
    [owner, published, invalidCjs, consumerFixture('esm')],
    () => false,
    () => true,
  );

  // The conventional sibling and a registered consumer go through the SAME validator, so the sibling is
  // also held to the format and the direct payload link that only registered consumers used to prove.
  assert.deepEqual(
    violations.filter((violation) => violation.packageKey === './library/test-consumer/cjs/package.json'),
    [
      {
        rule: 'NR-54',
        packageKey: './library/test-consumer/cjs/package.json',
        message:
          "consumer must be a non-member 'standalone' fixture, or a member 'internal-consumer' or Git-only 'published' template; found kind 'standalone' with member=true",
      },
      {
        rule: 'NR-54',
        packageKey: './library/test-consumer/cjs/package.json',
        message: 'consumer fixture must set private=true',
      },
      {
        rule: 'NR-54',
        packageKey: './library/test-consumer/cjs/package.json',
        message: "consumer of './library/pkg' does not execute as CJS",
      },
      {
        rule: 'NR-54',
        packageKey: './library/test-consumer/cjs/package.json',
        message: "consumer fixture must define a non-empty 'test' script",
      },
      {
        rule: 'NR-54',
        packageKey: './library/test-consumer/cjs/package.json',
        message: "consumer must directly link '@scope/library' to './library/pkg' with a directory 'file:' dependency",
      },
    ],
  );
});

test("requires serial execution when a consumer fixture uses 'node --test'", () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
    'test:consumer': 'node ./test-consumer.ts',
  });
  const published = publishedPackage(
    { consumerTests: { cjs: ['./library/test-consumer/cjs'], esm: ['./library/test-consumer/esm'] } },
    undefined,
    {
      type: 'module',
      main: './dist/index.cjs',
      module: './dist/index.js',
      exports: { '.': { import: './dist/index.js', require: './dist/index.cjs' } },
    },
  );
  const cjs = consumerFixture('cjs');
  const esmFixture = consumerFixture('esm');
  const esm = {
    ...esmFixture,
    packageJson: {
      ...esmFixture.packageJson,
      scripts: { test: 'node --import tsx --test test/*.test.ts' },
    },
  };

  assert.deepEqual(
    validateScripts(
      [owner, published, cjs, esm],
      () => false,
      () => true,
    ),
    [
      {
        rule: 'NR-62',
        packageKey: './library/test-consumer/esm/package.json',
        message: "test-consumer parallelism is forbidden; 'node --test' must set '--test-concurrency=1'",
      },
    ],
  );
});

test('requires Forge scripts on the owner of a published payload containing Solidity', () => {
  const owner = devOwner({
    compile: 'tsc',
    clean: 'rm -rf ./dist *.tsbuildinfo',
    lint: 'eslint .',
    'pack:tarball': 'node ../fhevm-npm/fhevm-npm.ts publish pack ./library',
    'prettier:check': 'prettier --check .',
    'prettier:write': 'prettier --write .',
    fmt: 'npm run prettier:write',
    'fmt:check': 'npm run prettier:check',
    'check:publint': 'publint --strict ./pkg',
    check: 'npm run check:publint',
    'test:consumer': 'node ./test-consumer.ts',
  });
  const published = publishedPackage({});
  const fixture = consumerFixture('cjs');

  const violations = validateScripts([owner, published, fixture], (pkg) => pkg.key === published.key);

  assert.deepEqual(
    violations.filter((violation) => /'(forge:|compile|clean|lint|prettier:|generate)/.test(violation.message)),
    [
      {
        rule: 'forge-scripts',
        packageKey: './library/package.json',
        message: "package must define a non-empty 'forge:fmt' script for package './library/pkg' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './library/package.json',
        message:
          "package must define a non-empty 'forge:fmt:check' script for package './library/pkg' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './library/package.json',
        message: "package must define a non-empty 'forge:lint' script for package './library/pkg' containing Solidity",
      },
    ],
  );
});

test('requires Forge scripts directly on a non-published package containing Solidity', () => {
  const internalConsumer = loadedPackage(
    './e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    { name: '@scope/e2e-dev', private: true, scripts: { clean: 'rm -rf dist' } },
  );

  assert.deepEqual(
    validateScripts([internalConsumer], () => true),
    [
      {
        rule: 'NR-43',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'fmt' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'fmt:check' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'lint' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'prettier:check' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'prettier:write' script for private workspace hygiene",
      },
      {
        rule: 'forge-scripts',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'forge:fmt' script for package './e2e' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'forge:fmt:check' script for package './e2e' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './e2e/package.json',
        message: "package must define a non-empty 'forge:lint' script for package './e2e' containing Solidity",
      },
    ],
  );
});

test('requires Forge scripts on the adjacent -dev owner of a workspace-native pkg template', () => {
  const owner = loadedPackage(
    './template',
    { kind: 'internal-consumer', name: '@scope/template-dev', private: true, member: true },
    {
      name: '@scope/template-dev',
      private: true,
      scripts: {
        clean: 'npm run clean --prefix ./pkg',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
        lint: 'npm run lint --prefix ./pkg',
        'prettier:check': 'npm run prettier:check --prefix ./pkg',
        'prettier:write': 'npm run prettier:write --prefix ./pkg',
      },
    },
  );
  const template = loadedPackage(
    './template/pkg',
    { kind: 'internal-consumer', name: 'template-dev', private: true, member: true },
    {
      name: 'template-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
      },
    },
  );

  const violations = validateScripts([owner, template], (pkg) => pkg.key === template.key);

  assert.deepEqual(
    violations.filter((violation) => violation.rule === 'NR-43'),
    [],
  );
  assert.deepEqual(
    violations.filter((violation) => /'(forge:|compile|clean|lint|prettier:|generate)/.test(violation.message)),
    [
      {
        rule: 'forge-scripts',
        packageKey: './template/package.json',
        message: "package must define a non-empty 'forge:fmt' script for package './template/pkg' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './template/package.json',
        message:
          "package must define a non-empty 'forge:fmt:check' script for package './template/pkg' containing Solidity",
      },
      {
        rule: 'forge-scripts',
        packageKey: './template/package.json',
        message: "package must define a non-empty 'forge:lint' script for package './template/pkg' containing Solidity",
      },
    ],
  );
});

test('does not require package-level Forge scripts on the Make-orchestrated workspace root', () => {
  const root = loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true, type: 'module', scripts: { build: 'make build', 'test:ci': 'make ci' } },
  );

  assert.deepEqual(
    validateScripts([root], () => true),
    [],
  );
});

test('requires hygiene scripts on shared helpers', () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    { name: '@scope/common-dev', private: true, scripts: { clean: 'rm -rf dist', lint: 'eslint .' } },
  );

  assert.deepEqual(
    validateScripts([helper], () => false),
    [
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "package must define a non-empty 'fmt' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "package must define a non-empty 'fmt:check' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "package must define a non-empty 'prettier:check' script for private workspace hygiene",
      },
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "package must define a non-empty 'prettier:write' script for private workspace hygiene",
      },
    ],
  );
});

test("requires 'generate' and 'clean:generated' on any package that defines a 'generate:*' script", () => {
  const generator = loadedPackage(
    './generator',
    { kind: 'shared-helper', name: '@scope/generator-dev', private: true, member: true },
    {
      name: '@scope/generator-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist *.tsbuildinfo',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
        'generate:exports': 'node ./generate.ts',
      },
    },
  );

  assert.deepEqual(
    validateScripts([generator], () => false),
    [
      {
        rule: 'NR-43b',
        packageKey: './generator/package.json',
        message: "package must define a non-empty 'generate' script for the 'generate:*' scripts it defines",
      },
      {
        rule: 'NR-43b',
        packageKey: './generator/package.json',
        message: "package must define a non-empty 'clean:generated' script for the 'generate:*' scripts it defines",
      },
    ],
  );
});

test("rejects 'generate' or 'clean:generated' on a package with no 'generate:*' leaf", () => {
  const deadWiring = loadedPackage(
    './hollow',
    { kind: 'shared-helper', name: '@scope/hollow-dev', private: true, member: true },
    {
      name: '@scope/hollow-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        'clean:generated': 'rm -rf generated',
        generate: 'echo nothing',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  const violations = validateScripts([deadWiring], () => false);
  assert.deepEqual(
    violations.map((violation) => violation.message),
    [
      "'generate' exists but the package defines no 'generate:*' script; an aggregate over nothing is dead wiring",
      "'clean:generated' exists but the package defines no 'generate:*' script; an aggregate over nothing is dead wiring",
    ],
  );
});

test('requires every generator and deliverable check to be reachable from its verb', () => {
  const generator = loadedPackage(
    './generator',
    { kind: 'shared-helper', name: '@scope/generator-dev', private: true, member: true },
    {
      name: '@scope/generator-dev',
      private: true,
      scripts: {
        check: 'npm run check:sizes',
        'check:exports': 'node ./generate.ts --check',
        'check:sizes': 'node ./check-sizes.ts',
        'check:stray': 'node ./check-stray.ts',
        clean: 'rm -rf dist *.tsbuildinfo',
        'clean:generated': 'rm -rf generated',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
        generate: 'npm run generate:exports',
        'generate:exports': 'node ./generate.ts',
        'generate:genesis': 'node ./genesis.ts',
        'generate:stray': 'node ./stray.ts',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
      },
    },
  );

  assert.deepEqual(
    validateScripts([generator], () => false),
    [
      {
        rule: 'NR-43b',
        packageKey: './generator/package.json',
        message: "'generate:stray' is not reachable from 'generate'; the regeneration gate would never run it",
      },
      {
        rule: 'NR-47',
        packageKey: './generator/package.json',
        message: "'check:stray' is not reachable from 'check'",
      },
    ],
  );
});

test("requires 'clean:generated' to delete every export-manifest output", () => {
  const workspace = mkdtempSync(join(tmpdir(), 'fhevm-npm-scripts-manifest-'));
  try {
    writeFileSync(
      join(workspace, 'export.manifest.json'),
      JSON.stringify({
        outputs: {
          exports: './pkg/ts/index.ts',
          testConsumers: { esm: './test-consumer/esm/src/export.ts', cjs: './test-consumer/cjs/src/export.ts' },
        },
      }),
    );
    const generator = {
      ...loadedPackage(
        './generator',
        { kind: 'shared-helper', name: '@scope/generator-dev', private: true, member: true },
        {
          name: '@scope/generator-dev',
          private: true,
          scripts: {
            clean: 'rm -rf dist *.tsbuildinfo',
            'clean:generated': 'npm run clean:generate:exports',
            'clean:generate:exports': 'rm -rf pkg/ts/index.ts test-consumer/esm/src/export.ts',
            fmt: 'npm run prettier:write',
            'fmt:check': 'npm run prettier:check',
            generate: 'npm run generate:exports',
            'generate:exports': 'node ./generate.ts',
            lint: 'eslint .',
            'prettier:check': 'prettier --check .',
            'prettier:write': 'prettier --write .',
          },
        },
      ),
      directory: workspace,
    };

    assert.deepEqual(
      validateScripts([generator], () => false),
      [
        {
          rule: 'NR-43b',
          packageKey: './generator/package.json',
          message: "'clean:generated' does not delete export-manifest output './test-consumer/cjs/src/export.ts'",
        },
      ],
    );
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
});

test("requires 'clean' to delete '*.tsbuildinfo' when the package runs tsc", () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        lint: 'eslint && tsc -p ./tsconfig.json --noEmit',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([helper], () => false),
    [
      {
        rule: 'NR-43c',
        packageKey: './common/package.json',
        message:
          "'clean' must delete '*.tsbuildinfo'; the package runs tsc, and a surviving build-info file " +
          'lets the next typecheck resume from stale state',
      },
    ],
  );
});

test("follows 'npm run' references when checking what 'clean' deletes", () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      scripts: {
        clean: 'npm run clean:ts && npm run clean:self',
        'clean:self': 'npm run clean', // A cycle must not recurse forever.
        'clean:ts': 'rm -rf dist *.tsbuildinfo',
        lint: 'eslint && tsc -p ./tsconfig.json --noEmit',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([helper], () => false),
    [],
  );
});

test("skips flags after 'npm run' when resolving clean references", () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      scripts: {
        clean: 'npm run --silent clean:ts',
        'clean:ts': 'rm -rf dist *.tsbuildinfo',
        lint: 'eslint && tsc -p ./tsconfig.json --noEmit',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([helper], () => false),
    [],
  );
});

test("does not resolve cross-package 'npm run' clauses in the caller's namespace", () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      scripts: {
        // `wipe` exists locally but the clause is routed elsewhere; it must not count as coverage.
        clean: 'npm run wipe --prefix ../elsewhere',
        wipe: 'rm -rf dist *.tsbuildinfo',
        lint: 'eslint && tsc -p ./tsconfig.json --noEmit',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  const violations = validateScripts([helper], () => false);
  assert.equal(violations.length, 1);
  assert.match(violations[0]?.message ?? '', /'clean' must delete '\*\.tsbuildinfo'/);
});

test("requires a 'clean' script on a private source-owning package that has none", () => {
  const helper = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      // No `clean` on purpose — that is what this test asserts.
      scripts: {
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([helper], () => false),
    [
      {
        rule: 'NR-43c',
        packageKey: './common/package.json',
        message: "package must define a non-empty 'clean' script for removing its own build output",
      },
    ],
  );
});

test("does not require 'clean:generated' on a package with no generators", () => {
  const plain = loadedPackage(
    './plain',
    { kind: 'shared-helper', name: '@scope/plain-dev', private: true, member: true },
    {
      name: '@scope/plain-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([plain], () => false),
    [],
  );
});

test('rejects Solidity targets in Prettier scripts', () => {
  const internalConsumer = loadedPackage(
    './e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    {
      name: '@scope/e2e-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist *.tsbuildinfo',
        lint: 'eslint .',
        'prettier:check': 'prettier --check "contracts/**/*.sol"',
        'prettier:write': 'prettier --write "**/*.{js,json,md,sol,ts,yml}"',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([internalConsumer], () => false),
    [
      {
        rule: 'NR-44',
        packageKey: './e2e/package.json',
        message: "'prettier:check' must not target Solidity; use 'forge:fmt:check'",
      },
      {
        rule: 'NR-44',
        packageKey: './e2e/package.json',
        message: "'prettier:write' must not target Solidity; use 'forge:fmt'",
      },
    ],
  );
});

test("requires 'fmt' and 'fmt:check' to reach Prettier and Forge formatting scripts", () => {
  const noopFmt = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    {
      name: '@scope/common-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        fmt: 'echo done',
        'fmt:check': 'echo done',
      },
    },
  );
  assert.deepEqual(
    validateScripts([noopFmt], () => false),
    [
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "'fmt' does not reach 'prettier:write'",
      },
      {
        rule: 'NR-43',
        packageKey: './common/package.json',
        message: "'fmt:check' does not reach 'prettier:check'",
      },
    ],
  );

  const missingForge = loadedPackage(
    './sol',
    { kind: 'internal-consumer', name: '@scope/sol-dev', private: true, member: true },
    {
      name: '@scope/sol-dev',
      private: true,
      scripts: {
        clean: 'rm -rf out',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        'forge:fmt': 'forge fmt',
        'forge:fmt:check': 'forge fmt --check',
        'forge:lint': 'forge lint',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );
  assert.deepEqual(
    validateScripts([missingForge], () => true),
    [
      {
        rule: 'NR-43',
        packageKey: './sol/package.json',
        message: "'fmt' does not reach 'forge:fmt'",
      },
      {
        rule: 'NR-43',
        packageKey: './sol/package.json',
        message: "'fmt:check' does not reach 'forge:fmt:check'",
      },
    ],
  );

  const wiredIndirectly = loadedPackage(
    './sol',
    { kind: 'internal-consumer', name: '@scope/sol-dev', private: true, member: true },
    {
      name: '@scope/sol-dev',
      private: true,
      scripts: {
        clean: 'rm -rf out',
        lint: 'eslint .',
        'prettier:check': 'prettier --check .',
        'prettier:write': 'prettier --write .',
        'forge:fmt': 'forge fmt',
        'forge:fmt:check': 'forge fmt --check',
        'forge:lint': 'forge lint',
        'fmt:js': 'npm run prettier:write',
        fmt: 'npm run fmt:js && npm run forge:fmt',
        'fmt:check': 'npm run prettier:check && npm run forge:fmt:check',
      },
    },
  );
  assert.deepEqual(
    validateScripts([wiredIndirectly], () => true),
    [],
  );
});

test("follows same-package 'npm run' references when rejecting Solidity targets in Prettier scripts", () => {
  const indirect = loadedPackage(
    './e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    {
      name: '@scope/e2e-dev',
      private: true,
      scripts: {
        clean: 'rm -rf dist',
        lint: 'eslint .',
        'prettier:check': 'npm run prettier:check:sol',
        'prettier:check:sol': 'prettier --check "contracts/**/*.sol"',
        'prettier:write': 'npm run prettier:write:sol',
        'prettier:write:sol': 'prettier --write "**/*.{ts,sol}"',
        fmt: 'npm run prettier:write',
        'fmt:check': 'npm run prettier:check',
      },
    },
  );

  assert.deepEqual(
    validateScripts([indirect], () => false),
    [
      {
        rule: 'NR-44',
        packageKey: './e2e/package.json',
        message: "'prettier:check' must not target Solidity; use 'forge:fmt:check'",
      },
      {
        rule: 'NR-44',
        packageKey: './e2e/package.json',
        message: "'prettier:write' must not target Solidity; use 'forge:fmt'",
      },
    ],
  );
});

test('recognizes Solidity extensions without matching unrelated text', () => {
  assert.equal(prettierTargetsSolidity('prettier --check "**/*.{js,sol,ts}"'), true);
  assert.equal(prettierTargetsSolidity('prettier --check contracts/FHE.sol'), true);
  assert.equal(prettierTargetsSolidity('prettier --check "**/*.{js,json,md,ts,yml}"'), false);
  assert.equal(prettierTargetsSolidity('prettier --check console.ts'), false);
});

test("requires the exact 'prettier.config.js' filename and a reference to the workspace config", () => {
  const validCommonjs = loadedPackage(
    './hardhat/v2/e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    { type: 'commonjs', scripts: { 'prettier:check': 'prettier --check .' } },
  );
  const validJs = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    { type: 'module', scripts: { 'prettier:write': 'prettier --write .' } },
  );
  const missing = loadedPackage(
    './missing',
    { kind: 'shared-helper', name: '@scope/missing-dev', private: true, member: true },
    { type: 'module', scripts: { 'prettier:write': 'prettier --write .' } },
  );
  const incorrect = loadedPackage(
    './library',
    {
      kind: 'dev',
      name: '@scope/library-dev',
      private: true,
      member: true,
      publishedRelPath: './library/pkg',
    },
    { type: 'module', scripts: { 'prettier:check': 'prettier --check .' } },
  );
  const published = publishedPackage({}, { 'prettier:check': 'prettier --check .' });
  const contentsByFile = new Map([
    [
      '/workspace/hardhat/v2/e2e/prettier.config.js',
      "module.exports = import('../../../prettier.base.mjs').then((module) => module.default);\n",
    ],
    ['/workspace/common/prettier.config.js', "export { default } from '../prettier.base.mjs';\n"],
    ['/workspace/library/prettier.config.js', "export { default } from './local-prettier.mjs';\n"],
  ]);
  const filesByDirectory = new Map<string, readonly string[]>([
    ['/workspace/hardhat/v2/e2e', ['prettier.config.js']],
    ['/workspace/common', ['prettier.config.js']],
    ['/workspace/missing', []],
    ['/workspace/library', ['.prettierrc.mjs', 'prettier.config.js']],
    ['/workspace/library/pkg', []],
  ]);

  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [validCommonjs, validJs, missing, incorrect, published],
      (file) => contentsByFile.get(file),
      (directory) => filesByDirectory.get(directory) ?? [],
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './missing/package.json',
        message: "package with Prettier scripts must contain 'prettier.config.js' referencing '../prettier.base.mjs'",
      },
      {
        rule: 'NR-45',
        packageKey: './library/package.json',
        message: "Prettier configuration file '.prettierrc.mjs' is forbidden; use only 'prettier.config.js'",
      },
      {
        rule: 'NR-45',
        packageKey: './library/package.json',
        message: "'prettier.config.js' must contain: export { default } from '../prettier.base.mjs';",
      },
    ],
  );
});

test('forbids portable package configs from importing workspace files', () => {
  const owner = loadedPackage(
    './template',
    { kind: 'internal-consumer', name: '@scope/template-dev', private: true, member: true },
    { name: '@scope/template-dev', private: true },
  );
  const template = loadedPackage(
    './template/pkg',
    { kind: 'internal-consumer', name: 'template-dev', private: true, member: true },
    {
      name: 'template-dev',
      private: true,
      type: 'module',
      scripts: { 'prettier:check': 'prettier --check .' },
    },
  );
  const published = publishedPackage({ distribution: GIT_ONLY_DISTRIBUTION });
  const listFiles = (directory: string): readonly string[] => {
    if (directory === '/workspace/template/pkg') return ['prettier.config.js'];
    if (directory === '/workspace/library/pkg') return ['eslint.config.js'];
    return [];
  };
  const escapingContents = new Map([
    ['/workspace/template/pkg/prettier.config.js', "export { default } from '../../../prettier.base.mjs';\n"],
    ['/workspace/library/pkg/eslint.config.js', "export { default } from '../../eslint.base.mjs';\n"],
  ]);

  assert.deepEqual(
    validateConfigContainment([owner, template, published], (file) => escapingContents.get(file), listFiles),
    [
      {
        rule: 'NR-45',
        packageKey: './template/pkg/package.json',
        message:
          "'prettier.config.js' imports '../../../prettier.base.mjs', which resolves outside the portable package",
      },
      {
        rule: 'NR-45',
        packageKey: './library/pkg/package.json',
        message: "'eslint.config.js' imports '../../eslint.base.mjs', which resolves outside the portable package",
      },
    ],
  );

  assert.deepEqual(
    validateConfigContainment(
      [owner, template, published],
      () => "import eslint from '@eslint/js'; export default eslint.configs.recommended;\n",
      listFiles,
    ),
    [],
  );
});

test("reserves 'prettier.base.mjs' for the workspace root, beside its own 'prettier.config.js'", () => {
  const root = loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true },
  );
  const rootConfig = "export { default } from './prettier.base.mjs';\n";

  // The root is the sole package carrying two configs: the shared base, and the re-export that makes
  // Prettier discover a config for the root's own files. Any third filename is still forbidden.
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      () => rootConfig,
      () => ['.prettierrc.yml', 'prettier.base.mjs', 'prettier.config.js'],
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './package.json',
        message:
          "Prettier configuration file '.prettierrc.yml' is forbidden; use only 'prettier.base.mjs' or 'prettier.config.js'",
      },
    ],
  );

  // Both are required.
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      () => undefined,
      () => [],
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './package.json',
        message: "workspace root must contain 'prettier.base.mjs'",
      },
      {
        rule: 'NR-45',
        packageKey: './package.json',
        message: "workspace root must contain 'prettier.config.js' referencing './prettier.base.mjs'",
      },
    ],
  );

  // Present and correct, with a comment above the statement: prose is not a second source of truth.
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      () => `// Mandatory at the root: Prettier does not discover 'prettier.base.mjs'.\n${rootConfig}`,
      () => ['prettier.base.mjs', 'prettier.config.js'],
    ),
    [],
  );

  // A root config that restates options instead of re-exporting the base is a fork of it.
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      () => 'export default { singleQuote: true };\n',
      () => ['prettier.base.mjs', 'prettier.config.js'],
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './package.json',
        message: "'prettier.config.js' must contain: export { default } from './prettier.base.mjs';",
      },
    ],
  );
});

test("accepts trailing inline '//' comments on prettier.config.js re-exports while preserving strings", () => {
  const esm = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    { type: 'module', scripts: { 'prettier:check': 'prettier --check .' } },
  );
  const cjs = loadedPackage(
    './hardhat/v2/e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    { type: 'commonjs', scripts: { 'prettier:check': 'prettier --check .' } },
  );
  const badUrl = loadedPackage(
    './bad',
    { kind: 'shared-helper', name: '@scope/bad-dev', private: true, member: true },
    { type: 'module', scripts: { 'prettier:check': 'prettier --check .' } },
  );
  const contentsByFile = new Map([
    ['/workspace/common/prettier.config.js', "export { default } from '../prettier.base.mjs'; // shared\n"],
    [
      '/workspace/hardhat/v2/e2e/prettier.config.js',
      "module.exports = import('../../../prettier.base.mjs').then((module) => module.default); // shared\n",
    ],
    ['/workspace/bad/prettier.config.js', "export { default } from 'http://example.com/prettier.base.mjs';\n"],
  ]);

  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [esm, cjs, badUrl],
      (file) => contentsByFile.get(file),
      () => ['prettier.config.js'],
    ),
    [
      {
        rule: 'NR-45',
        packageKey: './bad/package.json',
        message: "'prettier.config.js' must contain: export { default } from '../prettier.base.mjs';",
      },
    ],
  );
});

test("rejects a Solidity Prettier plugin in workspace root 'prettier.base.mjs'", () => {
  const root = loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true },
  );
  const rootConfig = "export { default } from './prettier.base.mjs';\n";

  const withPlugin = new Map([
    ['/workspace/prettier.base.mjs', "export default { plugins: ['prettier-plugin-solidity'] };\n"],
    ['/workspace/prettier.config.js', rootConfig],
  ]);
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      (file) => withPlugin.get(file),
      () => ['prettier.base.mjs', 'prettier.config.js'],
    ),
    [
      {
        rule: 'NR-44',
        packageKey: './package.json',
        message:
          "'prettier.base.mjs' must not load a Solidity Prettier plugin; Solidity formatting belongs to 'forge fmt'",
      },
    ],
  );

  const commentOnly = new Map([
    [
      '/workspace/prettier.base.mjs',
      '// Never load prettier-plugin-solidity here.\nexport default { singleQuote: true };\n',
    ],
    ['/workspace/prettier.config.js', rootConfig],
  ]);
  assert.deepEqual(
    validatePrettierConfigs(
      '/workspace',
      [root],
      (file) => commentOnly.get(file),
      () => ['prettier.base.mjs', 'prettier.config.js'],
    ),
    [],
  );
});

test("requires root 'eslint.base.mjs' and package-level 'eslint.config.js'", () => {
  const root = loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true },
  );
  const valid = loadedPackage(
    './common',
    { kind: 'shared-helper', name: '@scope/common-dev', private: true, member: true },
    { scripts: { lint: 'eslint .' } },
  );
  const missing = loadedPackage(
    './e2e',
    { kind: 'internal-consumer', name: '@scope/e2e-dev', private: true, member: true },
    { scripts: { lint: 'eslint .' } },
  );
  const alternate = loadedPackage(
    './library',
    {
      kind: 'dev',
      name: '@scope/library-dev',
      private: true,
      member: true,
      publishedRelPath: './library/pkg',
    },
    { scripts: { lint: 'eslint .' } },
  );
  const commonjs = loadedPackage(
    './cjs-consumer',
    { kind: 'internal-consumer', name: '@scope/cjs-consumer-dev', private: true, member: true },
    { type: 'commonjs', scripts: { lint: 'eslint .' } },
  );
  const published = publishedPackage({}, { lint: 'eslint .' });
  const files = new Map<string, readonly string[]>([
    ['/workspace/', ['eslint.base.mjs', 'eslint.config.js']],
    ['/workspace/common', ['eslint.config.js']],
    ['/workspace/e2e', []],
    ['/workspace/library', ['eslint.config.js', 'eslint.config.mjs', '.eslintrc.json']],
    ['/workspace/library/pkg', ['eslint.config.mjs']],
    ['/workspace/cjs-consumer', ['eslint.config.js']],
  ]);

  assert.deepEqual(
    validateEslintConfigs(
      [root, valid, missing, alternate, commonjs, published],
      (directory) => files.get(directory) ?? [],
    ),
    [
      {
        rule: 'NR-46',
        packageKey: './package.json',
        message: "ESLint configuration file 'eslint.config.js' is forbidden; use only 'eslint.base.mjs'",
      },
      {
        rule: 'NR-46',
        packageKey: './e2e/package.json',
        message: "package with a 'lint' script must contain the exact file 'eslint.config.js'",
      },
      {
        rule: 'NR-46',
        packageKey: './library/package.json',
        message: "ESLint configuration file '.eslintrc.json' is forbidden; use only 'eslint.config.js'",
      },
      {
        rule: 'NR-46',
        packageKey: './library/package.json',
        message: "ESLint configuration file 'eslint.config.mjs' is forbidden; use only 'eslint.config.js'",
      },
      {
        rule: 'NR-46',
        packageKey: './library/pkg/package.json',
        message: "ESLint configuration file 'eslint.config.mjs' is forbidden; use only 'eslint.config.js'",
      },
    ],
  );

  assert.deepEqual(
    validateEslintConfigs([root], () => []),
    [
      {
        rule: 'NR-46',
        packageKey: './package.json',
        message: "workspace root must contain 'eslint.base.mjs'",
      },
    ],
  );
});

test('holds a shared ESLint layout module to the NR-46 layout layer', () => {
  const root = loadedPackage(
    '.',
    { kind: 'workspace-root', name: 'workspace', private: true, member: false },
    { name: 'workspace', private: true },
  );
  const generation = (key: string) =>
    loadedPackage(
      key,
      { kind: 'shared-helper', name: `@scope/${key.replaceAll('/', '-')}-dev`, private: true, member: true },
      { scripts: { lint: 'eslint .' } },
    );
  const v1 = generation('./family/v1');
  const v2 = generation('./family/v2');
  const lone = generation('./lone/v1');
  const outsider = generation('./other');
  const importLayout = (specifier: string) =>
    `import layout from '${specifier}';\nexport default [...layout(import.meta.dirname)];\n`;
  const layoutModule = "import base from '../eslint.base.mjs';\nexport default (dir) => base({ packageDir: dir });\n";
  const texts = new Map<string, string>([
    ['/workspace/family/v1/eslint.config.js', importLayout('../eslint.family.mjs')],
    ['/workspace/family/v2/eslint.config.js', importLayout('../eslint.family.mjs')],
    ['/workspace/family/eslint.family.mjs', layoutModule],
  ]);
  const files = (directory: string) =>
    directory.startsWith('/workspace/') && directory !== '/workspace/' ? ['eslint.config.js'] : [];

  // The accepted shape: named after its folder, outside every package, imports the base, two importers.
  assert.deepEqual(
    validateEslintLayoutModules({
      workspaceRoot: '/workspace',
      packages: [root, v1, v2],
      visibleFiles: ['family/eslint.family.mjs'],
      readTextFile: (file) => texts.get(file),
      listFiles: files,
    }),
    [],
  );

  // Every way to break it.
  const broken = new Map<string, string>([
    ['/workspace/family/v1/eslint.config.js', importLayout('../eslint.layout.mjs')],
    ['/workspace/family/v2/eslint.config.js', ''],
    ['/workspace/other/eslint.config.js', importLayout('../family/eslint.layout.mjs')],
    ['/workspace/family/eslint.layout.mjs', "export default () => [{ rules: { 'no-console': 'off' } }];\n"],
    ['/workspace/lone/eslint.lone.mjs', layoutModule],
    ['/workspace/lone/v1/eslint.config.js', importLayout('../eslint.lone.mjs')],
    ['/workspace/family/v2/eslint.shared.mjs', "import base from '../../eslint.base.mjs';\nexport default base;\n"],
    ['/workspace/eslint.extra.mjs', "import base from './eslint.base.mjs';\nexport default base;\n"],
    ['/workspace/excluded/eslint.excluded.mjs', ''],
    ['/workspace/family/eslint.Family.cjs', layoutModule],
  ]);
  const reported = validateEslintLayoutModules({
    workspaceRoot: '/workspace',
    packages: [root, v1, v2, lone, outsider],
    visibleFiles: [
      'eslint.base.mjs',
      'eslint.extra.mjs',
      'family/eslint.layout.mjs',
      'family/eslint.Family.cjs',
      'family/v2/eslint.shared.mjs',
      'family/v1/eslint.config.js',
      'lone/eslint.lone.mjs',
      'excluded/eslint.excluded.mjs',
    ],
    excludedRoots: ['/workspace/excluded'],
    readTextFile: (file) => broken.get(file),
    listFiles: files,
  }).map((violation) => `${violation.packageKey}: ${violation.message}`);

  assert.deepEqual(reported, [
    'eslint.extra.mjs: the workspace root holds only eslint.base.mjs; a shared ESLint layout module sits in the folder of the packages it serves',
    'eslint.extra.mjs: a shared ESLint layout module serves at least two packages; it is imported by 0, so inline it',
    "family/eslint.Family.cjs: a shared ESLint layout module is named 'eslint.<name>.mjs', with a lower-case name",
    'family/eslint.Family.cjs: a shared ESLint layout module serves at least two packages; it is imported by 0, so inline it',
    "family/eslint.layout.mjs: a shared ESLint layout module imports the workspace root's 'eslint.base.mjs'",
    'family/eslint.layout.mjs: a shared ESLint layout module gives paths only; rule settings belong to eslint.base.mjs',
    "family/eslint.layout.mjs: imported by 'other/eslint.config.js', which is not below the module's folder",
    "family/v2/eslint.shared.mjs: a shared ESLint layout module sits outside every package, but this one is inside 'family/v2'",
    'family/v2/eslint.shared.mjs: a shared ESLint layout module serves at least two packages; it is imported by 0, so inline it',
    'lone/eslint.lone.mjs: a shared ESLint layout module serves at least two packages; it is imported by 1, so inline it',
  ]);
});

function devOwner(scripts: Readonly<Record<string, string>>) {
  return loadedPackage(
    './library',
    {
      kind: 'dev',
      name: '@scope/library-dev',
      private: true,
      member: true,
      publishedRelPath: './library/pkg',
    },
    { name: '@scope/library-dev', private: true, scripts },
  );
}

function publishedPackage(
  capabilities: {
    readonly vendored?: ReturnType<typeof vendoredCapability>[];
    readonly distribution?: Distribution;
    readonly consumerTests?: { readonly cjs?: string[]; readonly esm?: string[] };
  },
  scripts?: Readonly<Record<string, string>>,
  packageJson?: Parameters<typeof loadedPackage>[2],
) {
  return loadedPackage(
    './library/pkg',
    { kind: 'published', name: '@scope/library', member: true, distribution: NPM_DISTRIBUTION, ...capabilities },
    { name: '@scope/library', version: '1.0.0', scripts, ...packageJson },
  );
}

function consumerFixture(moduleKind: 'cjs' | 'esm', ownerKey = './library', payloadName = '@scope/library') {
  const fixtureName = `${ownerKey.slice(2).replaceAll('/', '-')}-consumer-${moduleKind}`;
  return loadedPackage(
    `${ownerKey}/test-consumer/${moduleKind}`,
    {
      kind: 'standalone',
      name: fixtureName,
      private: true,
      member: false,
    },
    {
      name: fixtureName,
      private: true,
      type: moduleKind === 'esm' ? 'module' : 'commonjs',
      scripts: { test: 'node ./test.js' },
      devDependencies: { [payloadName]: 'file:../../pkg' },
    },
  );
}

function vendoredCapability() {
  return { relPath: './src/vendored', source: './sdk/source', reason: 'dev-package' } as const;
}
