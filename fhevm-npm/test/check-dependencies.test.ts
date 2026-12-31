import type { Violation } from '../base/diagnostics.ts';
import type { LoadedPackage } from '../base/npm.ts';
import type { PackageKind } from '../manifest.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  packagesThatDeclareImports,
  validateDependencyGroupPlacement,
  validateDependencyOrder,
  validateDevDependencyPlacement,
  validateForbiddenDependencies,
  validatePrivateRootPins,
  validatePublishedRootPinFloors,
  validateScriptDependencyDeclarations,
  validateSiblingRanges,
  validateSourceImportDeclarations,
  validateWorkspaceMemberSpecs,
} from '../base/checks/dependencies.ts';
import { collectScriptPackageUses, commandInvokesBinary } from '../base/script-dependencies.ts';
import { defaultWorkspaceRoot, toolRoot } from '../base/paths.ts';
import { loadedPackage, parseTestNpmManifest } from './helpers.ts';
import { defined } from '../base/defined.ts';

const root = loadedPackage(
  '.',
  {
    kind: 'workspace-root',
    name: 'workspace',
    private: true,
    member: false,
  },
  {
    name: 'workspace',
    private: true,
    devDependencies: {
      ethers: '6.17.0',
      hardhat: '2.28.6',
    },
  },
);

test('rule NR-20 rejects forbidden dependencies except on the exact package declaring an exception', () => {
  const manifest = parseTestNpmManifest({
    dependencies: { forbidden: ['solhint'] },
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
      './allowed': {
        kind: 'standalone',
        name: 'allowed',
        member: false,
        dependencyExceptions: ['solhint'],
      },
      './forbidden': {
        kind: 'standalone',
        name: 'forbidden',
        member: false,
      },
      './stale': {
        kind: 'standalone',
        name: 'stale',
        member: false,
        dependencyExceptions: ['solhint'],
      },
    },
  });
  const allowed = loadedPackage('./allowed', defined(manifest.packages['./allowed']), {
    devDependencies: { solhint: '6.2.1' },
  });
  const forbidden = loadedPackage('./forbidden', defined(manifest.packages['./forbidden']), {
    peerDependencies: { solhint: '^6.0.0' },
  });
  const stale = loadedPackage('./stale', defined(manifest.packages['./stale']), {});

  assert.deepEqual(validateForbiddenDependencies(manifest, [allowed, forbidden, stale]), [
    {
      rule: 'NR-20',
      packageKey: './forbidden/package.json',
      message: "package 'solhint' in 'peerDependencies' is forbidden by npm-manifest.json#dependencies.forbidden",
    },
    {
      rule: 'NR-20',
      packageKey: './stale/package.json',
      message: "dependency exception 'solhint' is unused; remove it from this package's manifest entry",
    },
  ]);
});

test("rule NR-34 requires kind 'dev' to use only devDependencies", () => {
  const valid = loadedPackage(
    './valid',
    {
      kind: 'dev',
      name: '@scope/valid-dev',
      private: true,
      member: true,
      publishedRelPath: './valid/pkg',
    },
    { devDependencies: { ethers: '6.17.0' } },
  );
  const invalid = loadedPackage(
    './invalid',
    {
      kind: 'dev',
      name: '@scope/invalid-dev',
      private: true,
      member: true,
      publishedRelPath: './invalid/pkg',
    },
    {
      dependencies: { ethers: '6.17.0' },
      peerDependencies: { hardhat: '^2.28.6' },
    },
  );

  assert.deepEqual(validateDevDependencyPlacement([valid]), []);
  assert.deepEqual(validateDevDependencyPlacement([invalid]), [
    {
      rule: 'NR-34',
      packageKey: './invalid/package.json',
      message: "kind 'dev' must declare 'ethers' in 'devDependencies', not 'dependencies'",
    },
    {
      rule: 'NR-34',
      packageKey: './invalid/package.json',
      message: "kind 'dev' must declare 'hardhat' in 'devDependencies', not 'peerDependencies'",
    },
  ]);
});

test('dependency sections must be alphabetically ordered', () => {
  const ordered = loadedPackage(
    './ordered',
    {
      kind: 'shared-helper',
      name: '@scope/ordered-dev',
      private: true,
      member: true,
    },
    {
      dependencies: {
        '@scope/first': '1.0.0',
        alpha: '1.0.0',
        zebra: '1.0.0',
      },
    },
  );
  const unordered = loadedPackage(
    './unordered',
    {
      kind: 'shared-helper',
      name: '@scope/unordered-dev',
      private: true,
      member: true,
    },
    {
      dependencies: {
        zebra: '1.0.0',
        alpha: '1.0.0',
      },
      devDependencies: {
        second: '1.0.0',
        first: '1.0.0',
      },
    },
  );

  assert.deepEqual(validateDependencyOrder([ordered]), []);
  assert.deepEqual(validateDependencyOrder([unordered]), [
    {
      rule: 'dependencies-order',
      packageKey: './unordered/package.json',
      message: "'dependencies' entries must be alphabetically ordered",
    },
    {
      rule: 'dependencies-order',
      packageKey: './unordered/package.json',
      message: "'devDependencies' entries must be alphabetically ordered",
    },
  ]);
});

test('rule NR-15 requires a file: link for a workspace member, and ignores external packages', () => {
  const target = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.2.3',
    },
  );
  const consumer = (spec: string): LoadedPackage =>
    loadedPackage(
      './consumer',
      {
        kind: 'internal-consumer',
        name: '@scope/consumer-dev',
        private: true,
        member: true,
      },
      {
        name: '@scope/consumer-dev',
        version: '0.0.0',
        devDependencies: {
          '@scope/library': spec,
          eslint: '^9.0.0',
        },
      },
    );

  // A range and the exact version both name the member by version; only the link is accepted.
  for (const spec of ['^1.2.3', '1.2.3']) {
    const violations = validateWorkspaceMemberSpecs([root, target, consumer(spec)]);
    assert.equal(violations.length, 1, spec);
    assert.equal(violations[0]?.rule, 'NR-15');
    assert.match(violations[0].message, /relative file: link/);
  }
  assert.deepEqual(validateWorkspaceMemberSpecs([root, target, consumer('file:../library/pkg')]), []);
});

test('rule NR-15 accepts a file: link only when it resolves to the member of that name', () => {
  const target = loadedPackage(
    './plugin/pkg',
    {
      kind: 'published',
      name: '@scope/plugin',
      member: true,
    },
    {
      name: '@scope/plugin',
      version: '1.2.3',
    },
  );
  const consumer = loadedPackage(
    './template/pkg',
    {
      kind: 'published',
      name: 'template',
      member: true,
      distribution: ['mirror'],
      mirror: { repository: 'https://example.com/template' },
    },
    {
      name: 'template',
      version: '0.0.0',
      devDependencies: { '@scope/plugin': 'file:../../plugin/pkg' },
    },
  );

  assert.deepEqual(validateWorkspaceMemberSpecs([root, target, consumer]), []);

  const wrongTarget = loadedPackage('./template/pkg', consumer.inventory, {
    ...consumer.packageJson,
    devDependencies: { '@scope/plugin': 'file:../../other/pkg' },
  });
  assert.equal(validateWorkspaceMemberSpecs([root, target, wrongTarget]).length, 1);
});

test('rule NR-15 lets an npm-distributed package link only npm-published members', () => {
  const target = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    {
      name: '@scope/library',
      version: '1.2.3',
    },
  );
  const published = loadedPackage(
    './application/pkg',
    {
      kind: 'published',
      name: '@scope/application',
      member: true,
      distribution: ['npm'],
    },
    {
      name: '@scope/application',
      version: '2.0.0',
      dependencies: { '@scope/library': 'file:../../library/pkg' },
    },
  );

  // Same installation root, npm-published target: legal, like any member edge.
  assert.deepEqual(validateWorkspaceMemberSpecs([root, target, published]), []);

  // Cross-root to an npm-published target: legal (the publish layer maps it to a registry range).
  const clusterRoot = loadedPackage(
    './cluster',
    {
      kind: 'workspace-root',
      name: 'cluster',
      private: true,
      member: false,
    },
    {
      name: 'cluster',
      private: true,
    },
  );
  const crossSource = loadedPackage(
    './cluster/app/pkg',
    {
      kind: 'published',
      name: '@scope/app',
      member: true,
      memberOf: './cluster',
      distribution: ['npm'],
    },
    {
      name: '@scope/app',
      version: '1.0.0',
      dependencies: { '@scope/library': 'file:../../../library/pkg' },
    },
  );
  assert.deepEqual(validateWorkspaceMemberSpecs([root, clusterRoot, target, crossSource]), []);

  // Cross-root to a PRIVATE helper: still forbidden for an npm-distributed source.
  const privateTarget = loadedPackage(
    './helper',
    {
      kind: 'shared-helper',
      name: '@scope/helper-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/helper-dev',
      private: true,
      version: '0.0.0',
    },
  );
  const linksPrivate = loadedPackage(
    './cluster/app/pkg',
    {
      kind: 'published',
      name: '@scope/app',
      member: true,
      memberOf: './cluster',
      distribution: ['npm'],
    },
    {
      name: '@scope/app',
      version: '1.0.0',
      dependencies: { '@scope/helper-dev': 'file:../../../helper' },
    },
  );
  const privateLink = validateWorkspaceMemberSpecs([root, clusterRoot, privateTarget, linksPrivate]);
  assert.equal(privateLink.length, 1);
  assert.match(privateLink[0]?.message ?? '', /must not link private/);
});

test('rule NR-16 rejects tarball dependencies even in mirror-only consumers', () => {
  const consumer = loadedPackage(
    './template/pkg',
    {
      kind: 'published',
      name: 'template',
      member: true,
      distribution: ['mirror'],
      mirror: { repository: 'https://example.com/template' },
    },
    {
      name: 'template',
      version: '0.0.0',
      devDependencies: { '@scope/plugin': 'file:../../tarballs/plugin.tgz' },
    },
  );

  assert.deepEqual(validateWorkspaceMemberSpecs([root, consumer]), [
    {
      rule: 'NR-16',
      packageKey: './template/pkg/package.json',
      message:
        "package '@scope/plugin' in 'devDependencies' uses forbidden tarball spec \"file:../../tarballs/plugin.tgz\"",
    },
  ]);
});

test('rule NR-31 requires imported root pins exactly and rejects unused declarations', () => {
  const importedWrong = loadedPackage(
    './imported',
    {
      kind: 'shared-helper',
      name: '@scope/imported-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/imported-dev',
      private: true,
      devDependencies: { ethers: '^6.17.0' },
    },
  );
  const unused = loadedPackage(
    './unused',
    {
      kind: 'shared-helper',
      name: '@scope/unused-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/unused-dev',
      private: true,
      devDependencies: { ethers: '6.17.0' },
    },
  );
  const missing = loadedPackage(
    './missing',
    {
      kind: 'shared-helper',
      name: '@scope/missing-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/missing-dev',
      private: true,
    },
  );

  const imports = new Map<string, ReadonlySet<string>>([
    ['./imported', new Set(['ethers'])],
    ['./unused', new Set()],
    ['./missing', new Set(['ethers'])],
  ]);
  const violations = validatePrivateRootPins([root, importedWrong, unused, missing], imports);
  assert.equal(violations.length, 4);
  assert.ok(violations.every((violation: Violation) => violation.rule === 'NR-31'));
  assert.equal(
    violations.find((violation: Violation) => violation.message.includes('must move'))?.message,
    "package 'ethers' must move from 'devDependencies' to 'dependencies' for kind 'shared-helper'",
  );
  assert.equal(
    violations.find((violation: Violation) => violation.packageKey === './missing/package.json')?.message,
    `imports root-pinned package 'ethers' but does not declare it; add "ethers": "6.17.0" to 'dependencies' as required for kind 'shared-helper'`,
  );
});

test('rule NR-31 matches private root specs including ranges and standalone consumers', () => {
  const rangedRoot = loadedPackage(
    '.',
    {
      kind: 'workspace-root',
      name: 'workspace',
      private: true,
      member: false,
    },
    {
      devDependencies: {
        typescript: '^6.0.2',
        tsx: '~4.23.0',
        viem: '2.55.19',
      },
    },
  );
  for (const kind of ['dev', 'shared-helper', 'internal-consumer', 'standalone'] as const) {
    const consumer = loadedPackage(
      './consumer',
      {
        kind,
        name: 'consumer-dev',
        private: true,
        member: false,
      },
      {
        private: true,
        devDependencies: {
          typescript: '6.0.2',
          tsx: '^4.23.0',
          viem: '^2.55.19',
        },
      },
    );
    const imports = new Map([['./consumer', new Set(['viem'])]]);
    const mismatches = validatePrivateRootPins([rangedRoot, consumer], imports).filter((violation: Violation) =>
      violation.message.includes('root dependency spec'),
    );
    assert.equal(mismatches.length, 3);
  }
  const aligned = loadedPackage(
    './aligned',
    {
      kind: 'standalone',
      name: 'aligned',
      private: true,
      member: false,
    },
    {
      private: true,
      devDependencies: {
        typescript: '^6.0.2',
        tsx: '~4.23.0',
        viem: '2.55.19',
      },
    },
  );
  const published = loadedPackage(
    './published',
    {
      kind: 'published',
      name: 'published',
      member: false,
    },
    { peerDependencies: { viem: '^2.55.19' } },
  );
  const mirror = loadedPackage(
    './mirror',
    {
      kind: 'published',
      name: 'mirror',
      member: false,
      distribution: ['mirror'],
    },
    { devDependencies: { typescript: '^5.9.3' } },
  );
  assert.deepEqual(validatePrivateRootPins([rangedRoot, aligned, published, mirror], new Map()), []);
});

test("rule NR-35 requires published dependency range floors to equal the workspace's exact root pins", () => {
  const pinnedRoot = loadedPackage(
    '.',
    {
      kind: 'workspace-root',
      name: 'workspace',
      private: true,
      member: false,
    },
    {
      devDependencies: {
        ethers: '6.17.0',
        viem: '2.55.19',
      },
    },
  );
  const valid = loadedPackage(
    './valid/pkg',
    {
      kind: 'published',
      name: '@scope/valid',
      member: true,
    },
    {
      dependencies: {
        ethers: '~6.17.0',
        unrelated: '1.0.0',
      },
      peerDependencies: { viem: '^2.55.19' },
    },
  );
  const invalid = loadedPackage(
    './invalid/pkg',
    {
      kind: 'published',
      name: '@scope/invalid',
      member: true,
    },
    {
      dependencies: { ethers: '>=6.17.0 <7' },
      peerDependencies: { viem: '^2.54.0' },
    },
  );
  const privatePackage = loadedPackage(
    './private',
    {
      kind: 'shared-helper',
      name: '@scope/private-dev',
      private: true,
      member: true,
    },
    { dependencies: { ethers: '^6.16.0' } },
  );

  assert.deepEqual(validatePublishedRootPinFloors([pinnedRoot, valid, invalid, privatePackage]), [
    {
      rule: 'NR-35',
      packageKey: './invalid/pkg/package.json',
      message: `'ethers' in 'dependencies' has unsupported range ">=6.17.0 <7"; use an exact, caret, or tilde range whose floor equals root pin "6.17.0"`,
    },
    {
      rule: 'NR-35',
      packageKey: './invalid/pkg/package.json',
      message: `'viem' in 'peerDependencies' has range "^2.54.0" with floor "2.54.0"; its floor must equal root pin "2.55.19"`,
    },
  ]);
});

test('npm-script executable detection resolves commands without matching ordinary arguments', () => {
  const uses = collectScriptPackageUses(
    {
      lint: 'npm run forge:lint && eslint && tsc --noEmit',
      'prettier:check': 'prettier --check "**/*.ts"',
      report: 'echo eslint prettier typescript',
    },
    new Map([
      ['eslint', 'eslint'],
      ['prettier', 'prettier'],
      ['tsc', 'typescript'],
    ]),
  );

  assert.deepEqual([...(uses.get('eslint') ?? [])], ['eslint']);
  assert.deepEqual([...(uses.get('prettier') ?? [])], ['prettier']);
  assert.deepEqual([...(uses.get('typescript') ?? [])], ['tsc']);
  assert.equal(commandInvokesBinary('echo eslint', 'eslint'), false);
});

test('rule NR-18 requires npm-script tools in devDependencies', () => {
  const rootPackage = loadedPackage(
    '.',
    {
      kind: 'workspace-root',
      name: 'workspace',
      private: true,
      member: false,
    },
    {
      name: 'workspace',
      private: true,
      devDependencies: {
        eslint: '^10.0.2',
        prettier: '^3.8.3',
        typescript: '^6.0.2',
      },
    },
  );
  const consumer = loadedPackage(
    './e2e',
    {
      kind: 'internal-consumer',
      name: '@scope/e2e-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/e2e-dev',
      private: true,
      dependencies: { prettier: '^3.8.3' },
      devDependencies: { eslint: '^10.0.2' },
    },
  );
  const scriptUses = new Map([
    [
      './e2e',
      new Map([
        ['eslint', new Set(['eslint'])],
        ['prettier', new Set(['prettier'])],
        ['typescript', new Set(['tsc'])],
      ]),
    ],
  ]);

  assert.deepEqual(validateScriptDependencyDeclarations([rootPackage, consumer], scriptUses), [
    {
      rule: 'NR-18',
      packageKey: './e2e/package.json',
      message:
        "npm scripts invoke 'prettier' from package 'prettier'; move it from 'dependencies' to 'devDependencies'",
    },
    {
      rule: 'NR-18',
      packageKey: './e2e/package.json',
      message:
        "npm scripts invoke 'tsc' from root dependency 'typescript' but do not declare it; add \"typescript\": \"^6.0.2\" to 'devDependencies'",
    },
  ]);
});

test('rule NR-32 keeps a dependency that differs by dependency group out of the root', () => {
  const first = loadedPackage(
    './family/v1',
    {
      kind: 'dev',
      name: '@scope/v1-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v1',
      publishedRelPath: './family/v1/pkg',
    },
    {
      name: '@scope/v1-dev',
      private: true,
      devDependencies: { hardhat: '^2.0.0' },
    },
  );
  const second = loadedPackage(
    './family/v2',
    {
      kind: 'dev',
      name: '@scope/v2-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v2',
      publishedRelPath: './family/v2/pkg',
    },
    {
      name: '@scope/v2-dev',
      private: true,
      devDependencies: { hardhat: '^3.0.0' },
    },
  );

  const violations = validateDependencyGroupPlacement([root, first, second]);
  assert.deepEqual(violations, [
    {
      rule: 'NR-32',
      packageKey: './package.json',
      message:
        "'hardhat' has master declaration \"2.28.6\" in sdk/package.json field 'devDependencies', but member packages across dependency groups use different ranges (./family/v1=^2.0.0, ./family/v2=^3.0.0); remove it from sdk/package.json, or align the member ranges if the difference is unintended",
    },
  ]);
});

test('rule NR-33 requires sibling ranges to agree', () => {
  const first = loadedPackage(
    './family/plugin',
    {
      kind: 'dev',
      name: '@scope/plugin-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v1',
      publishedRelPath: './family/plugin/pkg',
    },
    {
      name: '@scope/plugin-dev',
      private: true,
      devDependencies: { hardhat: '^2.1.0' },
    },
  );
  const second = loadedPackage(
    './family/e2e',
    {
      kind: 'internal-consumer',
      name: '@scope/e2e-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v1',
    },
    {
      name: '@scope/e2e-dev',
      private: true,
      devDependencies: { hardhat: '^2.2.0' },
    },
  );

  const violations = validateSiblingRanges([root, first, second]);
  assert.equal(violations.length, 2);
  assert.ok(violations.every((violation: Violation) => violation.rule === 'NR-33'));

  // Two file: links from different depths to the same member agree: compared by directory, not text.
  const deeper = loadedPackage(
    './family/template/pkg',
    {
      kind: 'internal-consumer',
      name: 'template-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v1',
    },
    {
      name: 'template-dev',
      private: true,
      devDependencies: { '@scope/plugin': 'file:../../plugin/pkg' },
    },
  );
  const shallower = loadedPackage(
    './family/e2e',
    {
      kind: 'internal-consumer',
      name: '@scope/e2e-dev',
      private: true,
      member: true,
      dependencyGroup: 'family/v1',
    },
    {
      name: '@scope/e2e-dev',
      private: true,
      devDependencies: { '@scope/plugin': 'file:../plugin/pkg' },
    },
  );
  assert.deepEqual(validateSiblingRanges([root, deeper, shallower]), []);
});

test('rule NR-18 requires every package a private package imports in its sources to be declared there', () => {
  const declared = loadedPackage(
    './declared',
    {
      kind: 'dev',
      name: '@scope/declared-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/declared-dev',
      private: true,
      devDependencies: {
        '@scope/library': 'file:../library/pkg',
        viem: '2.55.19',
      },
      peerDependencies: { hardhat: '^3.0.0' },
    },
  );
  const undeclared = loadedPackage(
    './undeclared',
    {
      kind: 'internal-consumer',
      name: '@scope/undeclared-dev',
      private: true,
      member: true,
    },
    {
      name: '@scope/undeclared-dev',
      private: true,
      devDependencies: { viem: '2.55.19' },
    },
  );
  const imports = new Map<string, ReadonlySet<string>>([
    // Declared in any field, the package itself, and Node built-ins are all accepted.
    ['./declared', new Set(['@scope/library', 'viem', 'hardhat', '@scope/declared-dev', 'fs', 'path'])],
    // A workspace package reached only through hoisting, and a registry package nobody declared here.
    ['./undeclared', new Set(['viem', '@scope/library', 'chai'])],
  ]);

  assert.deepEqual(
    validateSourceImportDeclarations({
      packages: [root, declared, undeclared],
      sourceUsesByPackage: imports,
    }),
    [
      {
        rule: 'NR-18',
        packageKey: './undeclared/package.json',
        message: "its sources import '@scope/library', which package.json does not declare",
      },
      {
        rule: 'NR-18',
        packageKey: './undeclared/package.json',
        message: "its sources import 'chai', which package.json does not declare",
      },
    ],
  );
});

test('rule NR-18 requires every package a published package imports to reach its user', () => {
  const packageJson = {
    name: '@scope/library',
    dependencies: { viem: '^2.0.0' },
    peerDependencies: { hardhat: '^3.0.0' },
    optionalDependencies: { fsevents: '^2.0.0' },
    devDependencies: {
      chai: '^4.0.0',
      hardhat: '^3.0.0',
    },
  };
  const library = loadedPackage(
    './library/pkg',
    {
      kind: 'published',
      name: '@scope/library',
      member: true,
    },
    packageJson,
  );
  const template = loadedPackage(
    './template/pkg',
    {
      kind: 'published',
      distribution: ['mirror'],
      name: '@scope/template',
      member: true,
    },
    {
      ...packageJson,
      name: '@scope/template',
    },
  );
  const imports = new Set(['viem', 'hardhat', 'fsevents', 'fs', '@scope/library', 'chai', 'zod']);

  assert.deepEqual(
    validateSourceImportDeclarations({
      packages: [library, template],
      sourceUsesByPackage: new Map([
        ['./library/pkg', imports],
        ['./template/pkg', new Set(['viem', 'chai', 'zod'])],
      ]),
    }),
    [
      {
        rule: 'NR-18',
        packageKey: './library/pkg/package.json',
        message:
          "its sources import 'chai', which package.json declares only in 'devDependencies': " +
          'npm does not install it for a user of the package',
      },
      {
        rule: 'NR-18',
        packageKey: './library/pkg/package.json',
        message: "its sources import 'zod', which package.json does not declare",
      },
      // The user of a template clones it, and installs its devDependencies too.
      {
        rule: 'NR-18',
        packageKey: './template/pkg/package.json',
        message: "its sources import 'zod', which package.json does not declare",
      },
    ],
  );
});

test('rule NR-18 reads the imports of the workspace root and of this tool, and not those of a standalone consumer', () => {
  const packages = (['workspace-root', 'dev', 'published', 'standalone'] as const).map((kind: PackageKind) =>
    loadedPackage(
      kind === 'workspace-root' ? '.' : `./${kind}`,
      {
        kind,
        member: false,
      },
      {},
    ),
  );
  const keysIn = (workspaceRoot: string): readonly string[] =>
    packagesThatDeclareImports(workspaceRoot, packages).map((pkg: LoadedPackage) => pkg.key);

  assert.deepEqual(keysIn(defaultWorkspaceRoot), ['.', './dev', './published', './fhevm-npm']);
  assert.deepEqual(keysIn('/another/workspace'), ['.', './dev', './published']);

  const tool = packagesThatDeclareImports(defaultWorkspaceRoot, packages).at(-1);
  assert.equal(tool?.directory, toolRoot);
  assert.equal(tool.packageJson.name, '@fhevm/fhevm-npm-dev');
});
