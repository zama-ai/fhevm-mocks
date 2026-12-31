import type { LoadedPackage } from '../base/npm.ts';
import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { validateOwnership } from '../base/checks/ownership.ts';
import { loadedPackage } from './helpers.ts';

test('accepts one dev owner with its published payload in pkg', () => {
  const owner = _devOwner('./library', './library/pkg');
  const published = _publishedPackage('./library/pkg');
  assert.deepEqual(validateOwnership([owner, published]), []);
});

test('reports invalid targets, missing owners, and multiple owners', () => {
  const misplaced = _devOwner('./misplaced', './somewhere/pkg');
  const first = _devOwner('./first', './shared/pkg');
  const second = _devOwner('./second', './shared/pkg');
  const shared = _publishedPackage('./shared/pkg');
  const orphan = _publishedPackage('./orphan/pkg');

  const violations = validateOwnership([misplaced, first, second, shared, orphan]);
  assert.equal(violations.filter((violation: Violation) => violation.rule === 'NR-03').length, 3);
  assert.equal(violations.filter((violation: Violation) => violation.rule === 'NR-55').length, 3);
  assert.ok(violations.some((violation: Violation) => violation.message.includes('2 dev owners')));
  assert.ok(violations.some((violation: Violation) => violation.packageKey === './orphan/pkg/package.json'));
});

function _devOwner(key: string, publishedRelPath: string): LoadedPackage {
  return loadedPackage(
    key,
    {
      kind: 'dev',
      name: `@scope/${key.slice(2)}-dev`,
      private: true,
      member: true,
      publishedRelPath,
    },
    {
      name: `@scope/${key.slice(2)}-dev`,
      private: true,
    },
  );
}

function _publishedPackage(key: string): LoadedPackage {
  return loadedPackage(
    key,
    {
      kind: 'published',
      name: `@scope/${key.slice(2)}`,
      member: true,
    },
    {
      name: `@scope/${key.slice(2)}`,
      version: '1.0.0',
    },
  );
}
