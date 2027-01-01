// Runs the style (style-config.mjs) on the files you name, or on the lines you changed.
//
//   node eslint-plugin-fhevm-devex/lint-style.mjs <file or folder>...   every line of these files
//   node eslint-plugin-fhevm-devex/lint-style.mjs --changed [path]...   only the uncommitted lines
//
//   --rule <name>   one rule only; repeat it for more
//   --summary       the number of problems per rule, without the list
//   --fix           fix what can be fixed; without it, no file is written

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ESLint } from 'eslint';

import styleConfig from './style-config.mjs';
import { ROOT } from './owners.mjs';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

/** The changed line ranges of each file in a `git diff --unified=0`, as `file -> [[first, last], ...]`. */
export function changedLines(diff) {
  const byFile = new Map();
  let file;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) file = line === '+++ /dev/null' ? undefined : line.slice('+++ b/'.length);
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk === null || file === undefined) continue;
    const first = Number(hunk[1]);
    const count = Number(hunk[2] ?? 1);
    if (count > 0) byFile.set(file, [...(byFile.get(file) ?? []), [first, first + count - 1]]);
  }
  return byFile;
}

/** A problem counts when the line it starts on changed. */
export const isOnChangedLine = (message, ranges) =>
  ranges.some(([first, last]) => message.line >= first && message.line <= last);

/** The files that style-config.mjs reads. */
export const isLinted = (file) => /\.(?:ts|js|mjs|sol|ya?ml|sh)$|(?:^|\/)Makefile$/.test(file);

function uncommittedLines(paths) {
  const only = paths.length === 0 ? [ROOT] : paths;
  const diff = git('diff', '--unified=0', '--no-color', '--no-ext-diff', '--diff-filter=d', 'HEAD', '--', ...only);
  const changed = new Map([...changedLines(diff)].filter(([file]) => isLinted(file)));
  const untracked = git('ls-files', '--others', '--exclude-standard', '--', ...only)
    .split('\n')
    .filter(isLinted);
  for (const file of untracked) changed.set(file, [[1, readFileSync(join(ROOT, file), 'utf8').split('\n').length]]);
  return changed;
}

async function lint({ targets, rules, keep, fix }) {
  const isKept = (file) => (message) =>
    message.fatal || ((rules.length === 0 || rules.includes(message.ruleId?.split('/').at(-1))) && keep(file, message));
  const problems = [];
  // With --fix, one file at a time: ESLint shows its filter a problem, not the file it is in.
  for (const group of fix ? targets.map((target) => [target]) : [targets]) {
    const eslint = new ESLint({
      cwd: ROOT,
      overrideConfigFile: join(ROOT, 'eslint-plugin-fhevm-devex/style-config.mjs'),
      warnIgnored: false,
      errorOnUnmatchedPattern: false,
      fix: fix ? isKept(relative(ROOT, group[0])) : false,
    });
    const results = await eslint.lintFiles(group);
    if (fix) await ESLint.outputFixes(results);
    for (const result of results) {
      const file = relative(ROOT, result.filePath);
      problems.push(...result.messages.filter(isKept(file)).map((message) => ({ file, ...message })));
    }
  }
  return problems;
}

function print(problems, summary) {
  const counts = new Map();
  const errors = problems.filter(({ severity }) => severity === 2);
  for (const { file, line, column, message, ruleId, severity } of problems) {
    const name = ruleId?.split('/').at(-1) ?? 'parse-error';
    counts.set(name, (counts.get(name) ?? 0) + 1);
    if (!summary) console.log(`${file}:${line}:${column} ${severity === 2 ? '' : 'warning: '}${message} (${name})`);
  }
  for (const [name, count] of [...counts].sort((a, b) => b[1] - a[1]))
    console.log(`${String(count).padStart(6)}  ${name}`);
  const warnings = problems.length - errors.length;
  const advice = warnings === 0 ? '' : `, ${warnings} warning(s)`;
  console.log(errors.length === 0 ? `✅ no style problem${advice}` : `❌ ${errors.length} style problem(s)${advice}`);
  return errors.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      changed: { type: 'boolean', default: false },
      rule: { type: 'string', multiple: true, default: [] },
      summary: { type: 'boolean', default: false },
      fix: { type: 'boolean', default: false },
    },
  });
  if (!values.changed && positionals.length === 0) {
    console.error('Name a file or a folder, or use --changed.');
    process.exit(2);
  }
  const known = Object.keys(styleConfig.at(-1).rules).map((name) => name.split('/').at(-1));
  const unknown = values.rule.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    console.error(`Unknown rule: ${unknown.join(', ')}. The rules are: ${known.join(', ')}.`);
    process.exit(2);
  }
  const paths = positionals.map((path) => resolve(path));
  const changed = values.changed ? uncommittedLines(paths) : undefined;
  const targets = changed === undefined ? paths : [...changed.keys()].map((file) => join(ROOT, file));
  const keep = (file, message) => changed === undefined || isOnChangedLine(message, changed.get(file) ?? []);
  const problems = targets.length === 0 ? [] : await lint({ targets, rules: values.rule, keep, fix: values.fix });
  process.exitCode = print(problems, values.summary) === 0 ? 0 : 1;
}
