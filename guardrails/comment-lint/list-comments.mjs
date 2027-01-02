// Lists every comment of a repository, for an inventory. Read-only.
//
//   node guardrails/comment-lint/list-comments.mjs [file or folder]...    from the root; all the files of git by default
//
//   --context <n>   the whole comment, then the next n lines of code after `|`, instead of its first words
//
// Line comments that follow each other are one comment, as for the lint. In the files where a comment starts with `#`, a
// comment after code is listed only when it holds a tag. The end of the list names the kinds of files that it does not
// read.

import { basename, extname } from 'node:path';
import { parseArgs } from 'node:util';

import { listFiles, readComments } from './read-comments.mjs';

/** @returns {never} */
function stop(message) {
  console.error(message);
  process.exit(2);
}

/** @returns {{ paths: string[], context: number | undefined }} */
function readArguments() {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { context: { type: 'string' } } });
    const { context } = values;
    if (context !== undefined && !/^[1-9]\d*$/.test(context)) stop('Write a number of lines after --context, from 1.');
    return { paths: positionals, context: context === undefined ? undefined : Number(context) };
  } catch (error) {
    return stop(error.message);
  }
}

function firstWords(lines, group) {
  for (const { text, line, column } of group) {
    const source = lines[line - 1].slice(column, column + text.length);
    // `text` has a space in place of each mark of the comment, but also of the code between backticks.
    const marks = /^[\s*/]*/.exec(source)?.[0].length ?? 0;
    const words = source.slice(Math.min(marks, text.search(/\S|$/))).trim();
    if (words !== '') return words.slice(0, 80);
  }
  return '';
}

const isAfterCode = (lines, [{ line, column }]) =>
  lines[line - 1]
    .slice(0, column)
    .replace(/[/*#]+$/, '')
    .trim() !== '';

/** The number of each line that holds only a comment. */
const commentLines = (lines, groups) =>
  new Set(groups.filter((group) => !isAfterCode(lines, group)).flatMap((group) => group.map(({ line }) => line)));

function withContext({ lines, group, notCode, size }) {
  const end = group.at(-1).line;
  const own = lines.slice(group[0].line - 1, end);
  const comment = isAfterCode(lines, group) ? [] : own;
  const next = lines.slice(end).filter((text, index) => text.trim() !== '' && !notCode.has(end + index + 1));
  const code = comment.length === 0 ? own : next.slice(0, size);
  const indent = Math.min(
    ...[...comment, ...code].filter((text) => text.trim() !== '').map((text) => text.search(/\S/)),
  );
  return [
    ...comment.map((text) => `  ${text.slice(indent)}`.trimEnd()),
    ...code.map((text) => `  | ${text.slice(indent)}`.trimEnd()),
  ].join('\n');
}

const { paths, context } = readArguments();
const notRead = new Map();
let count = 0;
for (const file of listFiles(paths)) {
  try {
    const read = readComments(file);
    if (read === undefined) {
      const kind = extname(file) || basename(file);
      notRead.set(kind, (notRead.get(kind) ?? 0) + 1);
      continue;
    }
    const { lines } = read.source;
    const notCode = commentLines(lines, read.groups);
    for (const group of read.groups) {
      const place = `${file}:${group[0]?.line}`;
      console.log(
        context === undefined
          ? `${place}  ${firstWords(lines, group)}`
          : `${place}\n${withContext({ lines, group, notCode, size: context })}\n`,
      );
      count += 1;
    }
  } catch (error) {
    console.error(`${file}: not read, ${error.message}`);
    process.exitCode = 1;
  }
}
console.log(`${count} comment(s)`);
if (notRead.size > 0) console.log(`Not read: ${[...notRead].map(([kind, files]) => `${kind} (${files})`).join(', ')}`);
