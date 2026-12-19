import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { ManifestValidationError, parseNpmManifest } from '../manifest.ts';

const SCHEMA: unknown = JSON.parse(
  readFileSync(new URL('../../schemas/npm-manifest.schema.json', import.meta.url), 'utf8'),
);

// tarballs.relPath is a prefixed relative path: `./`, then segments, none of them `.` or `..`.
const ACCEPTED: readonly string[] = ['./tarballs', './out/tarballs', './.x'];
const REJECTED: readonly string[] = ['./a/..', './a/./b', './a//b', './a/', './é', './a\\b', './/a', 'tarballs', '.'];

/**
 * The smallest manifest the loader accepts, with `tarballs.relPath` set to the value under test.
 */
function manifestWith(relPath: string): unknown {
  return {
    $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
    foundry: {
      version: '1.5.1-stable',
    },
    tarballs: {
      relPath,
    },
    packageJson: {
      'workspace-root': {
        required: ['name'],
        excluded: [],
      },
    },
    packages: {
      '.': {
        kind: 'workspace-root',
        type: 'esm',
        browser: false,
        name: 'workspace',
        private: true,
        member: false,
      },
    },
  };
}

/**
 * Whether the `tarballs` part of the schema accepts the value.
 */
function schemaAccepts(relPath: string): boolean {
  const ajv = new Ajv2020({
    strict: false,
  });
  ajv.addSchema(SCHEMA as object, 'npm-manifest');
  const validate = ajv.compile({
    $ref: 'npm-manifest#/properties/tarballs',
  });
  return validate({
    relPath,
  });
}

test('the loader accepts tarballs.relPath exactly when it is a prefixed relative path', () => {
  for (const relPath of ACCEPTED) assert.doesNotThrow(() => parseNpmManifest(manifestWith(relPath)), relPath);
  for (const relPath of REJECTED) {
    assert.throws(() => parseNpmManifest(manifestWith(relPath)), ManifestValidationError, relPath);
  }
});

test('the schema accepts tarballs.relPath exactly when it is a prefixed relative path', () => {
  for (const relPath of ACCEPTED) assert.equal(schemaAccepts(relPath), true, relPath);
  for (const relPath of REJECTED) assert.equal(schemaAccepts(relPath), false, relPath);
});
