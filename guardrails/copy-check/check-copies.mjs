#!/usr/bin/env node
// Checks that nobody edited, deleted or added a file in what this repository copies from a shared source.
//
//   node guardrails/copy-check/check-copies.mjs [<root of the repository>]    by default, the root is two folders up
//
// `copies.json`, beside this script, holds the fingerprint of each copied file. The script that copies the files
// writes it: never change it by hand. This check cannot see a change made in both, so look at it in a review.
//
// Exit status: 0 when the copies are right, 1 when one is not, 2 when the list cannot be read.

import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORD = join(HERE, 'copies.json');
const root = resolve(process.argv[2] ?? dirname(dirname(HERE)));

function stop(message) {
  console.error(message);
  process.exit(2);
}

const hashOf = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

/** The files of a copied folder, relative to it. */
const filesOf = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && entry.name !== '.DS_Store')
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((file) => !file.split('/').includes('node_modules'));

let copies;
try {
  ({ copies } = JSON.parse(readFileSync(RECORD, 'utf8')));
} catch (error) {
  stop(`${RECORD} cannot be read: ${error.message}\nCopy the files again from their source: it writes this list.`);
}
if (copies === null || typeof copies !== 'object' || Object.keys(copies).length === 0)
  stop(`${RECORD} lists no copy, so this check protects nothing. Copy the files again from their source.`);

const problems = [];
let count = 0;
const compare = (path, expected) => {
  count += 1;
  if (!lstatSync(join(root, path), { throwIfNoEntry: false })?.isFile()) problems.push(`deleted: ${path}`);
  else if (hashOf(join(root, path)) !== expected) problems.push(`edited:  ${path}`);
};
for (const [place, recorded] of Object.entries(copies)) {
  if (typeof recorded === 'string') {
    compare(place, recorded);
    continue;
  }
  for (const [file, expected] of Object.entries(recorded)) compare(`${place}/${file}`, expected);
  if (!existsSync(join(root, place))) continue;
  for (const file of filesOf(join(root, place)))
    if (!Object.hasOwn(recorded, file) && !`${place}/${file}`.endsWith('/copy-check/copies.json'))
      problems.push(`added:   ${place}/${file}`);
}

if (problems.length > 0) {
  console.error(
    `❌ ${problems.length} copied file(s) differ from their source:\n${problems.map((line) => `  ${line}`).join('\n')}\n` +
      'The next update would lose this change, or refuse to run. Undo it, make it in the source, then copy again. What ' +
      'is specific to this repository goes in its own configuration, not in a copy.',
  );
  process.exitCode = 1;
} else {
  console.log(`✅ ${count} copied files: nobody changed them`);
}
