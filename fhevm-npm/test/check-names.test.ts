import assert from 'node:assert/strict';
import test from 'node:test';

import { validatePackageNames } from '../base/checks/package-names.ts';
import { GIT_ONLY_DISTRIBUTION, loadedPackage, NPM_DISTRIBUTION } from './helpers.ts';

test('accepts the -dev convention and matching manifest names', () => {
  const violations = validatePackageNames([
    loadedPackage(
      './feature',
      { kind: 'shared-helper', name: '@scope/feature-dev', private: true, member: true },
      { name: '@scope/feature-dev', private: true, version: '0.0.0' },
    ),
  ]);
  assert.deepEqual(violations, []);
});

// The -dev suffix, private: true and version 0.0.0 of a private development package, and a published name without
// -dev, are TOPOR-04.1 to 04.4: CEL rules, test/check-cel.test.ts.

test('reports a package.json name that differs from the manifest', () => {
  const violations = validatePackageNames([
    loadedPackage(
      './feature',
      { kind: 'shared-helper', name: '@scope/feature-dev', private: true, member: true },
      { name: '@scope/feature', version: '0.0.0' },
    ),
  ]);
  // No rule says the name equals the manifest's: the tag is package-name.
  assert.deepEqual(
    violations.map((violation) => violation.rule),
    ['package-name'],
  );
});

test('an npm-published package that sets private breaks NR-09; a Git-only one may set it (DISTR-05)', () => {
  const violations = validatePackageNames([
    loadedPackage(
      './library/pkg',
      { kind: 'published', name: '@scope/library', member: false, distribution: NPM_DISTRIBUTION },
      { name: '@scope/library', private: true },
    ),
    loadedPackage(
      './template/pkg',
      { kind: 'published', name: 'template', member: false, distribution: GIT_ONLY_DISTRIBUTION },
      { name: 'template', private: true },
    ),
  ]);
  assert.deepEqual(
    violations.map((violation) => [violation.packageKey, violation.rule, violation.message]),
    [['./library/pkg/package.json', 'NR-09', 'an npm-published package cannot set private: true']],
  );
});
