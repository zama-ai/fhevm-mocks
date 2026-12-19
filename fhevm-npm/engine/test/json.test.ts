import assert from 'node:assert/strict';
import test from 'node:test';
import { duplicateJsonKeys } from '../base/json.ts';

test('duplicateJsonKeys finds nothing in JSON without a key written twice', () => {
  assert.deepEqual(duplicateJsonKeys('{"a": 1, "b": {"a": [1, {"a": true}]}, "c": null}'), []);
  assert.deepEqual(duplicateJsonKeys('[1, "x", false]'), []);
  assert.deepEqual(duplicateJsonKeys('42'), []);
});

test('duplicateJsonKeys gives the pointer of each object that writes a key twice', () => {
  const text = '{"a": 1, "a": 2, "b": {"c": [{"d": 0, "d": 1, "d": 2}], "c": []}}';

  assert.deepEqual(duplicateJsonKeys(text), [
    {
      pointer: '/b/c/0',
      key: 'd',
      count: 3,
    },
    {
      pointer: '/b',
      key: 'c',
      count: 2,
    },
    {
      pointer: '',
      key: 'a',
      count: 2,
    },
  ]);
});

test('duplicateJsonKeys reads escapes in keys and braces or quotes inside strings', () => {
  const text = '{"x/y~": {"\\u0061": "}{\\"", "a": "]["}, "x/y~": 0}';

  assert.deepEqual(duplicateJsonKeys(text), [
    {
      pointer: '/x~1y~0',
      key: 'a',
      count: 2,
    },
    {
      pointer: '',
      key: 'x/y~',
      count: 2,
    },
  ]);
});
