import assert from 'node:assert/strict';
import test from 'node:test';

import { validatePackageNames } from '../base/checks/package-names.ts';
import { loadedPackage } from './helpers.ts';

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

// The -dev suffix, private: true and version 0.0.0 of a private development package, a published name without -dev,
// and package.json#name matching the manifest are TOPOR-04.1 to 04.5: CEL rules, test/check-cel.test.ts.

test('reports a package.json name that differs from the manifest under TOPOR-04.5', () => {
  const violations = validatePackageNames([
    loadedPackage(
      './feature',
      { kind: 'shared-helper', name: '@scope/feature-dev', private: true, member: true },
      { name: '@scope/feature', version: '0.0.0' },
    ),
  ]);
  assert.deepEqual(
    violations.map((violation) => [violation.rule, violation.subRule]),
    [['package-name', 'TOPOR-04.5']],
  );
});
