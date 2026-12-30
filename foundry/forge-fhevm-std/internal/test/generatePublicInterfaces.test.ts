// The two checks of internal/generatePublicInterfaces.ts that guard ICleartextErrors: the prefix of every error, and
// the parameter types of every private declaration of the same error.
//
// Run with `npm run test:internal`.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { requirePrefix, requireSameSelectors } from '../generatePublicInterfaces.ts';

/**
 * Runs `body` with a temporary folder that holds `files`, then deletes the folder.
 */
function _withHostDir(files: Readonly<Record<string, string>>, body: (hostDir: string) => void): void {
  const hostDir = mkdtempSync(join(tmpdir(), 'public-interfaces-'));
  try {
    for (const [name, text] of Object.entries(files)) writeFileSync(join(hostDir, name), text);
    body(hostDir);
  } finally {
    rmSync(hostDir, {
      recursive: true,
      force: true,
    });
  }
}

void test('an error whose name lacks the prefix of its interface is refused, with its name', () => {
  assert.throws(() => {
    requirePrefix({
      interfaceName: 'ICleartextErrors',
      prefix: 'CleartextError',
      names: ['CleartextErrorEmptyCtHandles', 'InvalidSigner'],
    });
  }, /ICleartextErrors: InvalidSigner does not start with 'CleartextError'/);
});

void test('errors that all carry the prefix pass, and an interface with no prefix takes any name', () => {
  assert.doesNotThrow(() => {
    requirePrefix({
      interfaceName: 'ICleartextErrors',
      prefix: 'CleartextError',
      names: ['CleartextErrorA'],
    });
  });
  assert.doesNotThrow(() => {
    requirePrefix({
      interfaceName: 'IACL',
      prefix: undefined,
      names: ['SenderNotAllowed'],
    });
  });
});

void test('a private declaration with other parameter types is refused: the public copy would have another selector', () => {
  const lib = 'library LibX {\n    error CleartextErrorHandleUninitialized(uint256 handle);\n}\n';
  _withHostDir({ 'LibX.sol': lib }, (hostDir: string) => {
    assert.throws(() => {
      requireSameSelectors({
        errors: [
          {
            name: 'CleartextErrorHandleUninitialized',
            declaration: 'error CleartextErrorHandleUninitialized(bytes32 handle);',
          },
        ],
        hostDir,
      });
    }, /LibX\.sol: CleartextErrorHandleUninitialized\(uint256\), not \(bytes32\)/);
  });
});

void test('private declarations with the same parameter types pass, whatever the parameter names', () => {
  const lib = 'library LibX {\n    error CleartextErrorHandleUninitialized(bytes32 h);\n}\n';
  _withHostDir({ 'LibX.sol': lib }, (hostDir: string) => {
    assert.doesNotThrow(() => {
      requireSameSelectors({
        errors: [
          {
            name: 'CleartextErrorHandleUninitialized',
            declaration: 'error CleartextErrorHandleUninitialized(bytes32 handle);',
          },
        ],
        hostDir,
      });
    });
  });
});
