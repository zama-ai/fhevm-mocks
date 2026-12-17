import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCliOptions } from '../cli-options.ts';

test('global verbosity counts -v through -vvvv and caps additional flags', () => {
  assert.equal(parseCliOptions(['check', 'names']).verbosity, 0);
  assert.equal(parseCliOptions(['check', 'names', '-v']).verbosity, 1);
  assert.equal(parseCliOptions(['-vv', 'check', 'names']).verbosity, 2);
  assert.equal(parseCliOptions(['check', 'names', '-vvv']).verbosity, 3);
  assert.equal(parseCliOptions(['-vvvv', 'check', 'names']).verbosity, 4);
  assert.equal(parseCliOptions(['-vvvvv', 'check', 'names']).verbosity, 4);
  assert.equal(parseCliOptions(['check', 'names', '--verbose', '--verbose']).verbosity, 2);
});

test("'sync vendored' accepts '--ci', which is off by default", () => {
  const plain = parseCliOptions(['sync', 'vendored']);
  const ci = parseCliOptions(['sync', 'vendored', '--ci']);
  if (plain.command !== 'sync-vendored' || ci.command !== 'sync-vendored') throw new Error('unreachable');

  assert.equal(plain.ci, false);
  assert.equal(ci.ci, true);
});

test("'version list' is the first grouped command and keeps list-versions' flags", () => {
  const plain = parseCliOptions(['version', 'list']);
  assert.equal(plain.command, 'version-list');
  if (plain.command !== 'version-list') throw new Error('unreachable');
  assert.deepEqual([plain.checkNpmjs, plain.json], [false, false]);

  const full = parseCliOptions(['version', 'list', '--check-npmjs', '--json']);
  if (full.command !== 'version-list') throw new Error('unreachable');
  assert.deepEqual([full.checkNpmjs, full.json], [true, true]);

  const places = parseCliOptions(['version', 'list', '--places']);
  if (places.command !== 'version-list') throw new Error('unreachable');
  assert.equal(places.places, true);
  assert.throws(() => parseCliOptions(['version', 'list', '--places', '--check-npmjs']), /do not combine/);
});

test('version releases takes a package key, and --json', () => {
  const options = parseCliOptions(['version', 'releases', './hardhat/v3/plugin/pkg', '--json']);
  assert.equal(options.command, 'version-releases');
  if (options.command !== 'version-releases') throw new Error('unreachable');
  assert.deepEqual([options.key, options.json], ['./hardhat/v3/plugin/pkg', true]);
});

test('consumer lock regeneration defaults to every fixture', () => {
  const options = parseCliOptions(['test-consumer-regenerate-package-lock']);
  assert.equal(options.command, 'test-consumer-regenerate-package-lock');
  if (options.command !== 'test-consumer-regenerate-package-lock') throw new Error('unreachable');
  assert.equal(options.packageSelector, undefined);
});

test('consumer lock regeneration accepts one owner or fixture selector', () => {
  const options = parseCliOptions([
    'test-consumer-regenerate-package-lock',
    './host-contracts-cleartext/v14/test-consumer/esm',
  ]);
  assert.equal(options.command, 'test-consumer-regenerate-package-lock');
  if (options.command !== 'test-consumer-regenerate-package-lock') throw new Error('unreachable');
  assert.equal(options.packageSelector, './host-contracts-cleartext/v14/test-consumer/esm');
});

test("test-consumer uses fresh installation by default and accepts '--ci'", () => {
  const fresh = parseCliOptions(['test-consumer', './host-contracts-cleartext/v13']);
  assert.equal(fresh.command, 'test-consumer');
  if (fresh.command !== 'test-consumer') throw new Error('unreachable');
  assert.equal(fresh.ci, false);

  const ci = parseCliOptions(['test-consumer', './host-contracts-cleartext/v13', '--ci']);
  assert.equal(ci.command, 'test-consumer');
  if (ci.command !== 'test-consumer') throw new Error('unreachable');
  assert.equal(ci.ci, true);
});

test("test-consumer accepts '--build-linked-dependencies'", () => {
  const options = parseCliOptions([
    'test-consumer',
    './host-contracts-cleartext/v14/test-consumer/esm',
    '--build-linked-dependencies',
  ]);
  assert.equal(options.command, 'test-consumer');
  if (options.command !== 'test-consumer') throw new Error('unreachable');
  assert.equal(options.buildLinkedDependencies, true);
});

test("test-consumer accepts '--test-file' without implicitly enabling '--run'", () => {
  const options = parseCliOptions([
    'test-consumer',
    './host-contracts-cleartext/v14/test-consumer/esm',
    '--test-file',
    'test/fhe-rand.test.ts',
  ]);
  assert.equal(options.command, 'test-consumer');
  if (options.command !== 'test-consumer') throw new Error('unreachable');
  assert.equal(options.testFile, 'test/fhe-rand.test.ts');
  assert.equal(options.run, false);
});
