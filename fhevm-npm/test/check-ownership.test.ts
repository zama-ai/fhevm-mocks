import assert from 'node:assert/strict';
import test from 'node:test';

import { validateOwnership } from '../base/checks/ownership.ts';
import { loadedPackage } from './helpers.ts';

test('accepts one dev owner with its published payload in pkg', () => {
  const owner = devOwner('./library', './library/pkg');
  const published = publishedPackage('./library/pkg');
  assert.deepEqual(validateOwnership([owner, published]), []);
});

test('reports a dev owner whose payload is not at its own key followed by /pkg (TOPOR-05.1)', () => {
  const misplaced = devOwner('./misplaced', './somewhere/pkg');

  assert.deepEqual(
    validateOwnership([misplaced, publishedPackage('./somewhere/pkg')]).map((violation) => violation.subRule),
    ['TOPOR-05.1'],
  );
});

// TOPOR-05.2 and TOPOR-05.3 are CEL rules: test/check-cel.test.ts and the check --rule mutants test them.

function devOwner(key: string, publishedRelPath: string) {
  return loadedPackage(
    key,
    {
      kind: 'dev',
      name: `@scope/${key.slice(2)}-dev`,
      private: true,
      member: true,
      publishedRelPath,
    },
    { name: `@scope/${key.slice(2)}-dev`, private: true },
  );
}

function publishedPackage(key: string) {
  return loadedPackage(
    key,
    { kind: 'published', name: `@scope/${key.slice(2)}`, member: true },
    { name: `@scope/${key.slice(2)}`, version: '1.0.0' },
  );
}
