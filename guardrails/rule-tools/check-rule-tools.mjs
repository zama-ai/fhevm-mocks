#!/usr/bin/env node
// Checks the form of RULE-TOOLS.md, the page that lists what enforces the rules of a repository. Read-only, no
// dependency.
//
//   node guardrails/rule-tools/check-rule-tools.mjs [root of the repository]    the current folder by default
//
//   --ignore <folder>    its package.json files give no `npm run` script, such as a folder of fixtures: a name, or a
//                        path from the root. Repeat it for several folders
//
// Exit status: 0 when the form is right, 1 when it is not, 2 when the script is called the wrong way.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const FILE = 'RULE-TOOLS.md';
const SECTIONS = ['Tools', 'How to add one', 'What the server requires', 'Limits and traps', 'Words'];
const COLUMNS = ['Rank', 'Method', 'Tool here', 'Run by', 'Example'];
const METHODS = {
  2: 'Design',
  3: 'Generation',
  4: 'Compiler, linter, formatter',
  5: 'Test',
  6: 'Custom check',
  7: 'Refusal',
  8: 'Conditional refusal',
  9: 'Confirmation',
  10: 'Review',
  '11a': 'One line in AGENTS.md',
  '11b': 'A small skill',
  '11c': 'A rule file for certain paths',
};
const MAKEFILES = ['GNUmakefile', 'makefile', 'Makefile'];
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);
const HTML_TAG =
  /^(?:a|b|br|code|details|div|em|hr|i|img|kbd|li|ol|p|pre|span|strong|sub|summary|sup|table|tbody|td|th|thead|tr|ul)(?:\s[^<>]*)?\/?$/i;

let parsed;
try {
  parsed = parseArgs({ allowPositionals: true, options: { ignore: { type: 'string', multiple: true, default: [] } } });
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
const [rootArgument = '.', ...others] = parsed.positionals;
if (others.length > 0) {
  console.error('Usage: node check-rule-tools.mjs [root of the repository] [--ignore <folder>]...');
  process.exit(2);
}
const ignored = new Set(parsed.values.ignore.map((folder) => folder.replace(/^\.\/|\/+$/g, '')));
const root = resolve(rootArgument);
if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`${root} is not a folder.`);
  process.exit(2);
}
const path = join(root, FILE);
if (!statSync(path, { throwIfNoEntry: false })?.isFile()) {
  console.error(`✗ ${FILE} is not a file of ${root}. Create it from the template of RULE-TOOLS-GUIDE.md.`);
  process.exit(1);
}

const errors = [];
const notes = [];
/** The commands of the page, with their line: those in the text, and those in the blocks of shell. */
const commands = [];
const linked = new Set();
let verified = 0;
let unverified = 0;

const lines = withoutComments(withoutFences(readFileSync(path, 'utf8').split(/\r?\n/)));
const sections = sectionsOf(lines);
checkSections();
checkTable();
const links = checkLinks();
checkCode();
checkPlaceholders();
checkAgentsFile();

for (const note of notes) console.log(`- ${note}`);
for (const error of errors) console.error(`✗ ${error}`);
console.log(
  `${errors.length === 0 ? '✓' : '✗'} ${FILE}: ${errors.length} error(s). Verified ${sections.length} section(s), ` +
    `${links} link(s) and ${verified} command(s). Not verified: ${unverified} command(s).`,
);
if (errors.length === 0) console.log('The form is right. Only a review can say that the content is.');
process.exit(errors.length === 0 ? 0 : 1);

/** Blanks the code blocks, so that line numbers stay right, and keeps the commands of those of shell. */
function withoutFences(all) {
  let fence = /** @type {{ mark: string, line: number, isShell: boolean } | undefined} */ (undefined);
  const kept = all.map((line, index) => {
    const [, mark, info = ''] = /^\s*(`{3,}|~{3,})\s*(.*)$/.exec(line) ?? [];
    if (fence !== undefined) {
      if (mark !== undefined && info === '' && mark.startsWith(fence.mark)) fence = undefined;
      else if (fence.isShell) {
        const code = line
          .replace(/(?:^|\s)#.*$/, '')
          .replace(/^\s*\$\s/, '')
          .trim();
        if (code !== '') commands.push({ code, line: index + 1, isShell: true });
      }
      return '';
    }
    if (mark === undefined) return line;
    fence = { mark, line: index + 1, isShell: /^(?:sh|bash|shell|console|zsh)\b/.test(info) };
    return '';
  });
  if (fence !== undefined) errors.push(`Line ${fence.line}: this code block is never closed, and hides what follows.`);
  return kept;
}

/** The text with what is between backticks replaced by spaces, in the same place. */
function withoutCode(text) {
  return text.replace(/(`+)[^`\n](?:.*?[^`])??\1(?!`)/g, (code) => ' '.repeat(code.length));
}

function withoutComments(all) {
  const text = all.join('\n');
  const visible = withoutCode(text);
  let result = '';
  let from = 0;
  for (const { index, 0: comment } of visible.matchAll(/<!--[\s\S]*?(?:-->|$(?![\s\S]))/g)) {
    result += text.slice(from, index) + comment.replace(/[^\n]/g, ' ');
    from = index + comment.length;
  }
  return (result + text.slice(from)).split('\n');
}

function sectionsOf(all) {
  const found = [];
  all.forEach((line, index) => {
    const title = /^## +(.+?)(?:\s+#+)?\s*$/.exec(line)?.[1];
    if (title !== undefined) found.push({ title, line: index + 1, body: [] });
    else found.at(-1)?.body.push({ text: line, line: index + 1 });
  });
  return found;
}

function checkSections() {
  const titles = sections.map(({ title }) => title);
  for (const title of SECTIONS) if (!titles.includes(title)) errors.push(`The section "## ${title}" is missing.`);
  for (const { title, line, body } of sections) {
    if (!SECTIONS.includes(title))
      errors.push(`Line ${line}: unknown section "${title}". Move its text, or delete it.`);
    else if (titles.indexOf(title) !== titles.lastIndexOf(title))
      errors.push(`Line ${line}: "${title}" appears twice.`);
    else if (body.every(({ text }) => /^\s*(?:#+\s.*)?$/.test(text)) && !hasBlock(line))
      errors.push(`Line ${line}: "${title}" is empty. Write "None." if there is nothing to say.`);
  }
  const known = titles.filter((title) => SECTIONS.includes(title));
  if (known.join() !== SECTIONS.filter((title) => known.includes(title)).join() && new Set(known).size === known.length)
    errors.push(`The sections are out of order. Expected: ${SECTIONS.join(', ')}.`);
}

/** Whether the section that starts at this line holds a command in a code block. */
function hasBlock(start) {
  const end = sections.find(({ line }) => line > start)?.line ?? Infinity;
  return commands.some(({ line }) => line > start && line < end);
}

function checkTable() {
  const tools = sections.find(({ title }) => title === 'Tools');
  if (tools === undefined) return;
  const rows = tools.body
    .filter(({ text }) => text.trim().startsWith('|'))
    .map(({ text, line }) => ({
      line,
      cells: text
        .trim()
        .replace(/^\||(?<!\\)\|$/g, '')
        .split(/(?<!\\)\|/)
        .map((cell) => cell.trim()),
    }));
  const header = rows.find(({ cells }) => cells[0] === COLUMNS[0]);
  if (header === undefined || header.cells.join('|') !== COLUMNS.join('|'))
    errors.push(`"Tools" needs a table with the columns: ${COLUMNS.join(', ')}.`);

  const ranked = rows.filter(({ cells }) => /^\d+[a-z]?$/.test(cells[0]));
  for (const [rank, method] of Object.entries(METHODS).sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10))) {
    const found = ranked.filter(({ cells }) => cells[0] === rank);
    if (found.length === 0)
      errors.push(`"Tools" has no row for rank ${rank}. Write "none" if the repository has nothing for it.`);
    if (found.length > 1) errors.push(`Line ${found[1].line}: rank ${rank} appears twice.`);
    for (const { line, cells } of found) {
      const [, name, tool = '', runner = ''] = cells;
      if (cells.length !== COLUMNS.length) {
        errors.push(
          `Line ${line}: rank ${rank} has ${cells.length} cells, not ${COLUMNS.length}. Write "\\|" for a "|" in a cell.`,
        );
        continue;
      }
      if (name.replaceAll('`', '') !== method) errors.push(`Line ${line}: rank ${rank} is "${method}", not "${name}".`);
      if (/^(?:|\?+|[-–—.…]+|todo.*|tbd.*|n\/?a)$/i.test(tool))
        errors.push(`Line ${line}: rank ${rank} names no tool. Write "none" if there is none.`);
      else if (!/^none\b/i.test(tool) && runner === '')
        errors.push(`Line ${line}: rank ${rank} does not say what runs the tool.`);
    }
  }
  for (const { line, cells } of ranked)
    if (!Object.hasOwn(METHODS, cells[0])) errors.push(`Line ${line}: rank ${cells[0]} does not belong in the table.`);
}

/** Whether a path exists with these capitals, which some systems ignore. */
function existsExactly(file) {
  let folder = root;
  for (const part of relative(root, file).split(sep).filter(Boolean)) {
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory() || !readdirSync(folder).includes(part))
      return false;
    folder = join(folder, part);
  }
  return true;
}

/** The anchors of a Markdown file: its titles as GitHub names them, and the ones that it writes in HTML. */
function anchorsOf(file) {
  const anchors = new Set();
  let fence;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark !== undefined && (fence === undefined || mark.startsWith(fence))) {
      fence = fence === undefined ? mark : undefined;
      continue;
    }
    if (fence !== undefined) continue;
    for (const [, id = ''] of line.matchAll(/<[a-z][^<>]*\s(?:id|name)="([^"]+)"/gi)) anchors.add(id.toLowerCase());
    const title = /^ {0,3}#{1,6}\s+(.+?)(?:\s+#+)?\s*$/.exec(line)?.[1];
    if (title === undefined) continue;
    const slug = title
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
      .replaceAll(' ', '-');
    // A title that is there twice gets a number.
    let anchor = slug;
    for (let count = 1; anchors.has(anchor); count += 1) anchor = `${slug}-${count}`;
    anchors.add(anchor);
  }
  return anchors;
}

function checkLinks() {
  let count = 0;
  const check = (target, line) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target === '') return;
    count += 1;
    const [before, anchor = ''] = target.split('#');
    let name = before === '' ? FILE : before;
    try {
      name = decodeURIComponent(name);
    } catch {
      // A "%" that is not a code is a part of the name.
    }
    const file = resolve(root, name);
    const inRoot = relative(root, file);
    linked.add(file);
    if (isAbsolute(name) || inRoot === '..' || inRoot.startsWith(`..${sep}`) || isAbsolute(inRoot))
      errors.push(`Line ${line}: the link ${name} leaves the repository.`);
    else if (!existsExactly(file)) errors.push(`Line ${line}: the linked file ${name} does not exist.`);
    else if (anchor !== '' && /\.md$/i.test(name) && !anchorsOf(file).has(anchor.toLowerCase()))
      errors.push(`Line ${line}: ${name} has no title for the anchor #${anchor}.`);
  };
  lines.forEach((line, index) => {
    const text = withoutCode(line);
    for (const [, inAngles, plain] of text.matchAll(/\]\((?:<([^<>]*)>|([^()\s]*(?:\([^()\s]*\)[^()\s]*)*))[^)]*\)/g))
      check(inAngles ?? plain, index + 1);
    const [, inAngles, plain] = /^\s*\[[^\]]+\]:\s+(?:<([^<>]*)>|(\S+))/.exec(text) ?? [];
    if (inAngles !== undefined || plain !== undefined) check(inAngles ?? plain, index + 1);
  });
  return count;
}

function checkCode() {
  lines.forEach((line, index) => {
    // The text of a link is a name, not a command.
    for (const [, code = ''] of line.replace(/\[[^\]]*\]\([^)]*\)/g, '').matchAll(/`([^`]+)`/g))
      commands.push({ code: code.trim(), line: index + 1, isShell: false });
  });
  let scripts;
  for (const { code, line, isShell } of commands) {
    const words = code.split(/\s+/);
    const names = words[0] === 'make' ? makeTargetsOf(words.slice(1)) : undefined;
    const script = words[0] === 'npm' ? npmScriptOf(words.slice(1)) : undefined;
    if (names !== undefined && names.targets.length > 0) {
      const known = targetsIn(join(root, names.folder));
      for (const target of names.targets) {
        if (known.names.has(target) || known.patterns.some((pattern) => pattern.test(target))) verified += 1;
        else if (known.isPartial) unverified += 1;
        else errors.push(`Line ${line}: no Makefile in ${names.folder} has a target "${target}".`);
      }
    } else if (script !== undefined) {
      scripts ??= npmScripts(root);
      if (scripts.has(script)) verified += 1;
      else errors.push(`Line ${line}: no package.json has a script "${script}".`);
    } else if (isShell || /^(?:\.\/)?[a-z][\w./-]*\s+\S/.test(code)) {
      unverified += 1;
    } else if (/^[\w@.-]+(?:\/[\w@.-]+)*\/?$/.test(code) && /[./]/.test(code) && code !== FILE) {
      if (existsSync(join(root, code)) && !linked.has(resolve(root, code)))
        notes.push(`Line ${line}: \`${code}\` is a path. Make it a link, so that it is verified.`);
    }
  }
}

/** The targets of a `make` command, and the folder that `-C` gives. */
function makeTargetsOf(words) {
  const targets = [];
  let folder = '.';
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (/^(?:&&|\|\|?|;|>)/.test(word)) break;
    if (word === '-C') folder = words[(index += 1)] ?? '.';
    else if (/^-[fIoW]$/.test(word)) index += 1;
    else if (/^(?:-j|-l)$/.test(word) && /^\d/.test(words[index + 1] ?? '')) index += 1;
    else if (/^[\w./-]+$/.test(word) && !word.startsWith('-')) targets.push(word);
  }
  return { targets, folder };
}

/** The script of an `npm run` command. */
function npmScriptOf(words) {
  let isRun = false;
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (/^(?:-w|--workspace|--prefix|-C)$/.test(word)) index += 1;
    else if (word.startsWith('-')) continue;
    else if (isRun) return /^[\w:./-]+$/.test(word) ? word : undefined;
    else if (word === 'run' || word === 'run-script') isRun = true;
    else return undefined;
  }
  return undefined;
}

/** The targets that the Makefile of a folder gives, with the files that it includes. */
function targetsIn(folder) {
  /** @type {{ names: Set<string>, patterns: RegExp[], isPartial: boolean }} */
  const found = { names: new Set(), patterns: [], isPartial: false };
  const seen = new Set();
  const read = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const included = /^\s*[-s]?include\s+(.+)$/.exec(line)?.[1];
      for (const name of included?.replace(/#.*$/, '').trim().split(/\s+/) ?? []) {
        const next = join(folder, name);
        if (!/[$*?[]/.test(name) && statSync(next, { throwIfNoEntry: false })?.isFile()) read(next);
        else found.isPartial = true;
      }
      if (/^[^:=#]*(?::{0,3}|[?+!])=/.test(line)) continue;
      for (const target of /^([^\s#:=][^#:=]*):/.exec(line)?.[1]?.trim().split(/\s+/) ?? [])
        if (target.includes('%'))
          found.patterns.push(new RegExp(`^${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('%', '.+')}$`));
        else found.names.add(target);
    }
  };
  const name = MAKEFILES.find((candidate) => existsSync(join(folder, candidate)));
  if (name !== undefined) read(join(folder, name));
  return found;
}

function npmScripts(folder, found = new Set()) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const inner = join(folder, entry.name);
      const isIgnored = ignored.has(entry.name) || ignored.has(relative(root, inner).split(sep).join('/'));
      if (!isIgnored && !SKIPPED_FOLDERS.has(entry.name)) npmScripts(inner, found);
    }
    if (!entry.isFile() || entry.name !== 'package.json') continue;
    try {
      const { scripts } = JSON.parse(readFileSync(join(folder, entry.name), 'utf8'));
      for (const name of Object.keys(scripts ?? {})) found.add(name);
    } catch {
      // A package.json that does not parse, such as a fixture, gives no script.
    }
  }
  return found;
}

function checkPlaceholders() {
  lines.forEach((line, index) => {
    const text = withoutCode(line).replace(/\]\(<[^<>]*>[^)]*\)/g, '');
    for (const [placeholder, inside] of text.matchAll(/<([A-Za-z][^<>]*)>/g))
      if (!HTML_TAG.test(inside) && !/^(?:https?:|mailto:)/.test(inside))
        errors.push(`Line ${index + 1}: the placeholder ${placeholder} is left.`);
  });
}

/** An agent must be led to the page by the file that it loads on its own. */
function checkAgentsFile() {
  const read = (name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : undefined);
  const agents = read('AGENTS.md');
  const claude = read('CLAUDE.md') ?? read(join('.claude', 'CLAUDE.md'));
  if (agents === undefined && claude === undefined)
    errors.push(`AGENTS.md does not exist, so nothing leads an agent to ${FILE}.`);
  if (agents !== undefined && !agents.includes(FILE))
    errors.push(`AGENTS.md does not name ${FILE}, so an agent will not read it.`);
  // With a CLAUDE.md, Claude Code does not read AGENTS.md, unless it is imported.
  if (claude !== undefined && !claude.includes(FILE) && !/@(?:\.\.?\/)?AGENTS\.md\b/.test(claude))
    errors.push(`CLAUDE.md does not import AGENTS.md and does not name ${FILE}, so Claude Code will not read it.`);
}
