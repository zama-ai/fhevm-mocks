// Lists every comment of a repository, for an inventory. Read-only.
//
//   node guardrails/comment-lint/list-comments.mjs [file or folder]...    from the root; all the files of git by default
//
// Line comments that follow each other are one comment, as for the lint. In the files where a comment starts with `#`, a
// comment after code is listed only when it holds a tag. The end of the list names the kinds of files that it does not
// read.

import { basename, extname } from 'node:path';

import { listFiles, readComments } from './read-comments.mjs';

const notRead = new Map();
let count = 0;
for (const file of listFiles(process.argv.slice(2))) {
  try {
    const read = readComments(file);
    if (read === undefined) {
      const kind = extname(file) || basename(file);
      notRead.set(kind, (notRead.get(kind) ?? 0) + 1);
      continue;
    }
    for (const group of read.groups) {
      const words = group.map((line) => read.source.lines[line.line - 1]?.slice(line.column).trim()).filter(Boolean);
      console.log(`${file}:${group[0]?.line}  ${(words[0] ?? '').slice(0, 80)}`);
      count += 1;
    }
  } catch (error) {
    console.error(`${file}: not read, ${error.message}`);
    process.exitCode = 1;
  }
}
console.log(`${count} comment(s)`);
if (notRead.size > 0) console.log(`Not read: ${[...notRead].map(([kind, files]) => `${kind} (${files})`).join(', ')}`);
