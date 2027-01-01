// Lists every comment of a repository, for an inventory. Read-only.
//
//   node comment-lint/list-comments.mjs [file or folder]...    from the root; all the files of git by default
//
// Line comments that follow each other are one comment, as for the lint. In YAML, shell and Makefiles, a comment after
// code is listed only when it starts with a tag.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import tseslint from 'typescript-eslint';

import { commentGroups } from './comment-tags.mjs';
import { hashComments } from './hash-comments.mjs';
import { solidityComments } from './solidity-comments.mjs';

const scriptComments = (text, filePath) =>
  tseslint.parser.parseForESLint(text, { comment: true, range: true, loc: true, filePath }).ast.comments;

const READERS = [
  [/\.(?:[cm]?[jt]s|[jt]sx)$/, scriptComments],
  [/\.sol$/, solidityComments],
  [/\.(?:ya?ml|sh)$|(?:^|\/)Makefile$/, hashComments],
];

const listed = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...process.argv.slice(2)],
  { encoding: 'utf8', maxBuffer: 2 ** 28 },
);
let count = 0;
let unread = 0;
for (const file of listed.split('\0').filter(Boolean)) {
  const reader = READERS.find(([name]) => name.test(file))?.[1];
  if (reader === undefined) continue;
  try {
    const text = readFileSync(file, 'utf8');
    const comments = reader(text, file);
    const source = { text, lines: text.split(/\r\n|\r|\n/), getAllComments: () => comments };
    for (const group of commentGroups(source)) {
      const words = group.map((line) => source.lines[line.line - 1].slice(line.column).trim()).filter(Boolean);
      console.log(`${file}:${group[0].line}  ${(words[0] ?? '').slice(0, 80)}`);
      count += 1;
    }
  } catch (error) {
    console.error(`${file}: not read, ${error.message}`);
    unread += 1;
  }
}
console.log(`${count} comment(s)`);
if (unread > 0) process.exitCode = 1;
