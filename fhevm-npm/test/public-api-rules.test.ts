import assert from 'node:assert/strict';
import test from 'node:test';

import { decidePubapir01, decidePubapir02 } from '../base/checks/public-api-rules.ts';

test('decidePubapir01: classifies reference parity violations as PUBAPIR-01.1 and reports missing HH3 reference', async () => {
  const result = await decidePubapir01('/unused', async () => ({
    referenceDirectory: '/unused/foundry/forge-fhevm-std/reference',
    files: [],
    violations: [
      'reference/fhevm/selectFork.json: missing doc.reviewedApi',
      'reference/fhevm/selectFork.json: example region foo not found',
    ],
  }));
  assert.deepEqual(
    result.violations.map((v) => v.subRule),
    ['PUBAPIR-01.1'],
  );
  assert.ok(result.undecided.some((u) => u.includes('PUBAPII-01')));
});

test('decidePubapir02: classifies example region violations as PUBAPIR-02.1', async () => {
  const result = await decidePubapir02('/unused', async () => ({
    referenceDirectory: '/unused/foundry/forge-fhevm-std/reference',
    files: [],
    violations: [
      'reference/fhevm/selectFork.json: missing doc.reviewedApi',
      'reference/fhevm/selectFork.json: example region foo not found',
    ],
  }));
  assert.deepEqual(
    result.violations.map((v) => v.subRule),
    ['PUBAPIR-02.1'],
  );
  assert.deepEqual(result.undecided, []);
});
