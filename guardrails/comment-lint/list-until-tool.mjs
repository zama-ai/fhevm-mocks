// Lists the comments that wait for a tool, marked `@until-tool`. Read-only.
//
//   node guardrails/comment-lint/list-until-tool.mjs [file or folder]...    from the root; all the files of git by default
//
//   --tag <name>   the name of the tag in this repository; repeat it if it has several
//
// Exit status: 0 when every marker is right, 1 when one is not, 2 when the script is called the wrong way.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { DEFAULT_TAGS, KINDS, isTagName, readUntilTool } from './comment-tags.mjs';
import { kindOf } from './files.mjs';
import { listFiles, readComments } from './read-comments.mjs';

let parsed;
try {
  parsed = parseArgs({ allowPositionals: true, options: { tag: { type: 'string', multiple: true } } });
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
const tags = parsed.values.tag ?? [DEFAULT_TAGS.untilTool];
const wrong = tags.find((tag) => !isTagName(tag));
if (wrong !== undefined) {
  console.error(`'${wrong}' is not the name of a tag, such as ${DEFAULT_TAGS.untilTool}.`);
  process.exit(2);
}

// In a file that is not read, a line that looks like a comment with the tag: nothing checks it.
const LOOKS_LIKE_ONE = new RegExp(String.raw`^\s*(?:\/\/+|#+|\/?\*+|--|;+|<!--|%+)\s*(?:${tags.join('|')})(?![\w-])`);

const found = [];
const errors = [];
for (const file of listFiles(parsed.positionals)) {
  const text = readFileSync(file, 'utf8');
  if (/\.mdx?$/i.test(file) || !tags.some((tag) => text.includes(tag))) continue;
  if (kindOf(file) === undefined) {
    text.split(/\r?\n/).forEach((line, index) => {
      if (LOOKS_LIKE_ONE.test(line)) errors.push(`${file}:${index + 1}: the lint does not read this kind of file.`);
    });
    continue;
  }
  try {
    const read = readComments(file);
    for (const line of read?.groups.flat() ?? [])
      for (const tag of tags) {
        const marker = readUntilTool(read?.source, line, tag);
        if (marker === undefined) continue;
        const where = `${file}:${line.line}`;
        if (marker.kind !== undefined && KINDS.includes(marker.kind)) found.push({ where, ...marker });
        else errors.push(`${where}: write "${tag} <${KINDS.join('|')}>: <what the tool must catch>".`);
      }
  } catch (error) {
    errors.push(`${file}: not read, ${error.message}`);
  }
}

for (const kind of KINDS) {
  const group = found.filter((marker) => marker.kind === kind);
  if (group.length === 0) continue;
  console.log(`${kind} (${group.length})`);
  for (const { where, tool } of group) console.log(`  ${where}  ${tool}`);
}
for (const error of errors) console.error(`✗ ${error}`);
console.log(`${found.length} comment(s) wait for a tool, ${errors.length} error(s).`);
process.exitCode = errors.length === 0 ? 0 : 1;
