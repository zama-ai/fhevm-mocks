// Runs ESLint on the files you name, or on the lines you changed.
//
//   node guardrails/typescript-lint/lint-style.mjs <file or folder>...   every line of these files
//   node guardrails/typescript-lint/lint-style.mjs --changed [path]...   only the uncommitted lines
//
//   --config <file>   the ESLint configuration; by default, the `eslint.config.*` of the root of the repository
//   --rule <name>     one rule only, with or without its prefix; repeat it for more
//   --summary         the number of problems per rule, without the list
//   --fix             fix what can be fixed; without it, no file is written

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { ESLint } from 'eslint';

const CONFIG_FILES = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map((extension) => `eslint.config.${extension}`);

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 });

/** The changed line ranges of each file in a `git diff --unified=0`, as `file -> [[first, last], ...]`. */
export function changedLines(diff) {
  const byFile = new Map();
  let file;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ '))
      file = line === '+++ /dev/null' ? undefined : line.slice('+++ b/'.length).replace(/\t$/, '');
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

const isInGit = (root) =>
  spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: root, stdio: 'ignore' }).status === 0;

/** What to compare with: the last commit, or nothing in a repository that has none. */
function lastCommit(root) {
  try {
    return git(root, 'rev-parse', '--verify', '--quiet', 'HEAD').trim();
  } catch {
    return git(root, 'hash-object', '-t', 'tree', '/dev/null').trim();
  }
}

/** The uncommitted lines of each file. ESLint leaves out the files that the configuration does not name. */
function uncommittedLines({ root, paths }) {
  const only = paths.length === 0 ? [root] : paths;
  const options = [
    '--unified=0',
    '--no-color',
    '--no-ext-diff',
    '--diff-filter=d',
    '--src-prefix=a/',
    '--dst-prefix=b/',
  ];
  // Without `core.quotePath=false`, git writes a name with an accent in another form.
  const changed = changedLines(
    git(root, '-c', 'core.quotePath=false', 'diff', ...options, lastCommit(root), '--', ...only),
  );
  for (const file of git(root, 'ls-files', '-z', '--others', '--exclude-standard', '--', ...only).split('\0'))
    if (file !== '') changed.set(file, [[1, Number.POSITIVE_INFINITY]]);

  // git quotes a name that holds a quote or a backslash: stop, a file that is not read would pass in silence.
  for (const file of changed.keys())
    if (!existsSync(join(root, file))) throw new Error(`Cannot read the name of a changed file: ${file}`);
  return changed;
}

/** Whether a name, with or without its prefix, is the one of this rule. */
const isNamed = (ruleId, name) => ruleId === name || ruleId?.split('/').at(-1) === name;

/** The rules that a block of the configuration turns on. */
async function rulesOf(config) {
  const { default: blocks } = await import(pathToFileURL(config).href);
  const isOn = ([, level]) => ![0, 'off'].includes([level].flat()[0]);
  const names = [blocks].flat(Infinity).flatMap(({ rules = {} }) =>
    Object.entries(rules)
      .filter(isOn)
      .map(([name]) => name),
  );
  return [...new Set(names)].sort();
}

async function lint({ root, config, targets, rules, keep, fix }) {
  const isKept = (file) => (message) =>
    message.fatal === true ||
    ((rules.length === 0 || rules.some((name) => isNamed(message.ruleId, name))) && keep(file, message));
  const problems = [];
  // With --fix, one file at a time: ESLint shows its filter a problem, not the file it is in.
  for (const group of fix ? targets.map((target) => [target]) : [targets]) {
    const eslint = new ESLint({
      cwd: root,
      overrideConfigFile: config,
      warnIgnored: false,
      errorOnUnmatchedPattern: false,
      fix: fix ? isKept(relative(root, group[0])) : false,
    });
    const results = await eslint.lintFiles(group);
    if (fix) await ESLint.outputFixes(results);
    for (const result of results) {
      const file = relative(root, result.filePath);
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

/** The root of the repository, or the folder itself outside git. */
function rootOf(folder) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: folder,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  } catch {
    return realpathSync(folder);
  }
}

/**
 * Runs the script, and returns its exit status: 0 without an error, 1 with one, 2 when it is called the wrong way.
 * @param {string[]} args
 * @param {{ root?: string, config?: string }} [options]
 */
export async function run(args, { root = rootOf(process.cwd()), config } = {}) {
  const wrong = (message) => {
    console.error(message);
    return 2;
  };
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        changed: { type: 'boolean', default: false },
        config: { type: 'string' },
        rule: { type: 'string', multiple: true, default: [] },
        summary: { type: 'boolean', default: false },
        fix: { type: 'boolean', default: false },
      },
    });
  } catch (error) {
    return wrong(error.message);
  }
  const { values, positionals } = parsed;
  if (!values.changed && positionals.length === 0) return wrong('Name a file or a folder, or use --changed.');

  const given = values.config === undefined ? config : resolve(values.config);
  const configFile = given ?? CONFIG_FILES.map((name) => join(root, name)).find((path) => existsSync(path));
  if (configFile === undefined || !existsSync(configFile))
    return wrong(`No ESLint configuration: ${configFile ?? `${root} has no eslint.config.* file`}. Use --config.`);

  if (values.rule.length > 0) {
    const known = await rulesOf(configFile);
    const unknown = values.rule.filter((name) => !known.some((ruleId) => isNamed(ruleId, name)));
    if (unknown.length > 0) return wrong(`Unknown rule: ${unknown.join(', ')}. The rules are: ${known.join(', ')}.`);
  }

  // git gives the real path of the root, and the current folder can be a link.
  const missing = positionals.filter((path) => !existsSync(path));
  if (missing.length > 0) return wrong(`No such file or folder: ${missing.join(', ')}.`);
  const paths = positionals.map((path) => realpathSync(path));
  if (values.changed && !isInGit(root)) return wrong(`${root} is not in a git repository: --changed needs one.`);
  const read = async (fix) => {
    const changed = values.changed ? uncommittedLines({ root, paths }) : undefined;
    const targets = changed === undefined ? paths : [...changed.keys()].map((file) => join(root, file));
    const keep = (file, message) => changed === undefined || isOnChangedLine(message, changed.get(file) ?? []);
    return targets.length === 0 ? [] : lint({ root, config: configFile, targets, rules: values.rule, keep, fix });
  };
  // A fix moves the lines: fix first, then read the changed lines again to report what is left.
  try {
    if (values.fix) await read(true);
    return print(await read(false), values.summary) === 0 ? 0 : 1;
  } catch (error) {
    return wrong(error.message);
  }
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await run(process.argv.slice(2));
