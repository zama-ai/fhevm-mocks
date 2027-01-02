// Reads the comments of the files of a git repository, in the groups that the lint uses. Read-only.

import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';

import tseslint from 'typescript-eslint';

import { commentGroups } from './comment-tags.mjs';
import { kindOf } from './files.mjs';
import { hashComments } from './hash-comments.mjs';
import { solidityComments } from './solidity-comments.mjs';

// The type of the parser leaves out its options.
const scriptComments = (text, filePath) =>
  /** @type {any} */ (tseslint.parser).parseForESLint(text, { comment: true, range: true, loc: true, filePath }).ast
    .comments;

const READERS = {
  typescript: scriptComments,
  javascript: scriptComments,
  solidity: solidityComments,
  hash: hashComments,
};

/** The files of the repository, committed or new, from the current folder. */
export function listFiles(paths = []) {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...paths], {
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
  });
  // A deleted file is still listed by git, and a link or a submodule is not a file of this repository.
  return [...new Set(listed.split('\0'))]
    .filter((file) => file !== '' && lstatSync(file, { throwIfNoEntry: false })?.isFile())
    .sort();
}

/** The groups of comments of a file, with its source, or undefined when this kind of file is not read. */
export function readComments(file) {
  const reader = READERS[kindOf(file)];
  if (reader === undefined) return undefined;
  const text = readFileSync(file, 'utf8');
  const comments = reader(text, file);
  const source = { text, lines: text.split(/\r\n|\r|\n/), getAllComments: () => comments };
  return { source, groups: commentGroups(source) };
}
