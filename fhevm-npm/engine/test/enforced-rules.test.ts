import assert from 'node:assert/strict';
import { Command } from 'commander';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { addRuleIdOption, parseCli } from '../cli-options.ts';
import { jsonDecidesRule } from '../commands/check-rule.ts';
import {
  ENFORCED_RULES,
  REQUIRED_OPTIONS,
  type RuleFileState,
  type RuleId,
  checkWithoutRule,
  mergePluginEnforcedRules,
  mergePluginRequiredOptions,
  missingRuleFiles,
  ruleFile,
  ruleFileState,
} from '../enforced-rules.ts';
import { getCachedWorkspacePlugins } from '../plugins/config.ts';

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const WORKSPACE_PLUGINS = getCachedWorkspacePlugins(WORKSPACE_ROOT);
const ALL_ENFORCED_RULES = mergePluginEnforcedRules(WORKSPACE_PLUGINS);
const ALL_REQUIRED_OPTIONS = mergePluginRequiredOptions(WORKSPACE_PLUGINS);

const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));
// The rule books whose IDs fhevm-npm checks report: the npm rules and the global rules.
const RULE_BOOKS = [
  '../../../rules/fhevm-npm/rules/entries/',
  '../../../rules/global/rules/entries/',
  '../../../rules/forge-fhevm-std/rules/entries/',
].map((path) => fileURLToPath(new URL(path, import.meta.url)));
// Well formed, and no rule will ever have it: rule numbers start at 01.
const UNKNOWN_RULE = 'NR-00';
const LAUNCHER = './fhevm-npm-cli ';
/** A rule ID in quotes, of any book: NR-, FR- or R-, followed by any text, so that a malformed one is caught too. */
const RULE_ID_IN_QUOTES = /['"`]((?:NR|FR|R)-[^'"`]*|(?:VERSR|LOCKR)-[0-9]+)['"`]/g;

/** Runs the CLI from an empty folder with an empty workspace root, so nothing it answers can come from files. */
function runCli(args: readonly string[]): { readonly status: number | null; readonly output: string } {
  const empty = mkdtempSync(join(tmpdir(), 'fhevm-npm-rule-id-'));
  const result = spawnSync(process.execPath, [CLI, '--root', empty, ...args], { cwd: empty, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

/** A "no" is exit code 1 with no output, so a commander error, which prints, never passes for one. */
function assertNo(args: readonly string[]): void {
  assert.deepEqual(runCli(args), { status: 1, output: '' }, args.join(' '));
}

/** The options a checked-by names: the words from the first option on. */
function optionsOf(checkedBy: string): readonly string[] {
  const words = checkedBy.slice(LAUNCHER.length).split(' ');
  const firstOption = words.findIndex((word) => word.startsWith('-'));
  return firstOption === -1 ? [] : words.slice(firstOption);
}

/** The command a checked-by names: the words after the launcher, up to the first option. */
function commandOf(checkedBy: string): string {
  const words = checkedBy.slice(LAUNCHER.length).split(' ');
  const firstOption = words.findIndex((word) => word.startsWith('-'));
  return (firstOption === -1 ? words : words.slice(0, firstOption)).join(' ');
}

function answer(command: string, id: string, extra: readonly string[] = []): boolean {
  const options = parseCli([...command.split(' '), ...extra, '--rule-id', id]);
  assert.equal(options.command, 'rule-id', `${command} --rule-id ${id} must answer instead of running`);
  if (options.command !== 'rule-id') throw new Error('unreachable');
  return options.enforced;
}

type RuleEntry = { readonly id: string; readonly tag: string; readonly check: string; readonly checkedBy?: string };

function readRuleEntries(): readonly RuleEntry[] {
  return RULE_BOOKS.flatMap((book) =>
    readdirSync(book)
      .filter((file) => file.endsWith('.md'))
      .map((file) => ({ book, file })),
  ).map(({ book, file }) => {
    const frontMatter = readFileSync(join(book, file), 'utf8').split('\n---')[0] ?? '';
    const field = (key: string): string | undefined => {
      // Plain, double-quoted, or single-quoted, as Prettier writes it ('' is a quote inside single quotes).
      const raw = new RegExp(`^${key}: (.*)$`, 'm').exec(frontMatter)?.[1];
      if (raw === undefined) return undefined;
      if (raw.startsWith("'")) return raw.slice(1, -1).replaceAll("''", "'");
      if (raw.startsWith('"')) return JSON.parse(raw) as string;
      return raw;
    };
    return {
      id: field('id') ?? file,
      tag: field('tag') ?? '',
      check: field('check') ?? '',
      checkedBy: field('checked-by'),
    };
  });
}

test('--rule-id exits 0 when the command enforces the rule and 1 when it does not', () => {
  assert.equal(runCli(['check', 'names', '--rule-id', 'TOPOR-04']).status, 0);
  assert.equal(runCli(['check', 'cel', '--rule-id', 'NR-01']).status, 0);
  assert.equal(runCli(['check', 'cel', '--rule-id', 'NR-40']).status, 0);
  assertNo(['check', 'names', '--rule-id', 'NR-01']);
  assertNo(['check', 'names', '--rule-id', 'NR-79']);
  assertNo(['check', 'names', '--rule-id', UNKNOWN_RULE]);
  assert.equal(runCli(['check', 'deployments', '--rule-id', 'NR-79']).status, 0);
});

test('--rule-id answers before required arguments and options are checked', () => {
  // `publish check` requires <payload>: the answer must not depend on it.
  assert.equal(runCli(['publish', 'check', '--rule-id', 'VERSR-03']).status, 0);
  // `scaffold` requires the option -o: the answer must not depend on it either.
  assertNo(['scaffold', '--rule-id', UNKNOWN_RULE]);
});

test('--rule-id prints nothing, so the words it receives never reach the output', () => {
  assert.equal(runCli(['check', 'names', '--rule-id', 'NR-01']).output, '');
  assert.equal(runCli(['check', 'names', '--rule-id', 'NR-79']).output, '');
});

test('an unknown command fails even with --rule-id', () => {
  assert.notEqual(runCli(['check', 'bogus', '--rule-id', 'NR-01']).status, 0);
});

test('--rule-id fails when the rest of the line is wrong, as the same line would without it', () => {
  assert.notEqual(runCli(['check', 'deployments', '--bse', 'main', '--rule-id', 'NR-84']).status, 0);
  assert.notEqual(runCli(['check', 'names', 'extra', '--rule-id', 'NR-01']).status, 0);
});

test('a rule that a check enforces only with an option is answered yes only with that option', () => {
  assertNo(['check', 'deployments', '--rule-id', 'NR-84']);
  assert.deepEqual(runCli(['check', 'deployments', '--base', 'main', '--rule-id', 'NR-84']), { status: 0, output: '' });
  assertNo(['sync', 'vendored', '--rule-id', 'NR-42a']);
  assert.deepEqual(runCli(['sync', 'vendored', '--check', '--rule-id', 'NR-42a']), { status: 0, output: '' });
  assertNo(['sync', 'pinned', '--rule-id', 'NR-21']);
  assert.deepEqual(runCli(['sync', 'pinned', '--check', '--rule-id', 'NR-21']), { status: 0, output: '' });
});

test('an option that turns the check off, or an empty value, does not count as the option', () => {
  // --digest prints the upstream digest instead of checking the copies, whatever --check says.
  assertNo(['sync', 'vendored', '--check', '--digest', '--rule-id', 'NR-42a']);
  assertNo(['check', 'deployments', '--base', '', '--rule-id', 'NR-84']);
});

test('sync vendored enforces the deployed comparison only when it fetches, and fully only outside CI mode', () => {
  assert.deepEqual(runCli(['sync', 'vendored', '--rule-id', 'NR-42d']), { status: 0, output: '' });
  // --check compares the digest without fetching, --digest prints instead of checking, and --ci leaves fhevm unread.
  assertNo(['sync', 'vendored', '--check', '--rule-id', 'NR-42d']);
  assertNo(['sync', 'vendored', '--digest', '--rule-id', 'NR-42d']);
  assertNo(['sync', 'vendored', '--ci', '--rule-id', 'NR-42d']);
});

test('the help command never answers --rule-id, so it cannot claim every rule', () => {
  assert.notEqual(runCli(['help', 'check', 'names', '--rule-id', UNKNOWN_RULE]).status, 0);
  assert.notEqual(runCli(['check', 'help', 'names', '--rule-id', UNKNOWN_RULE]).status, 0);
});

test('every leaf command gets --rule-id, and a table key that names no command is refused', () => {
  const program = new Command();
  program.command('alone');
  program.command('group').command('leaf');
  addRuleIdOption(program, { 'group leaf': ['NR-01'] });
  const leaves = [program.commands[0], program.commands[1]?.commands[0]];
  for (const leaf of leaves)
    assert.ok(
      leaf?.options.some((option) => option.long === '--rule-id'),
      leaf?.name(),
    );

  assert.throws(
    () => addRuleIdOption(new Command().addCommand(new Command('alone')), { 'group leafs': ['NR-01'] }),
    /'group leafs'/,
  );
});

test('every command of the table answers yes for each of its rules and no for an unknown rule', () => {
  const entries = new Map(readRuleEntries().map((entry) => [entry.id, entry]));
  for (const [command, ids] of Object.entries(ALL_ENFORCED_RULES)) {
    for (const id of ids) {
      // A rule that needs an option of this command has its own test above.
      if (ALL_REQUIRED_OPTIONS[command]?.[id] !== undefined && commandOf(entries.get(id)?.checkedBy ?? '') !== command)
        continue;
      const checkedBy = entries.get(id)?.checkedBy;
      const extra = checkedBy !== undefined && commandOf(checkedBy) === command ? optionsOf(checkedBy) : [];
      assert.equal(answer(command, id, extra), true, `${command} ${extra.join(' ')} --rule-id ${id}`);
    }
    assert.equal(answer(command, UNKNOWN_RULE), false, `${command} --rule-id ${UNKNOWN_RULE}`);
  }
});

test('a rule that two commands check between them is answered yes by both', () => {
  assert.equal(answer('check package-json', 'NR-53'), true);
  assert.equal(answer('check published-files', 'NR-53'), true);
  assert.equal(answer('check cel', 'NR-55'), true);
  assert.equal(answer('check scripts', 'NR-55'), true);
});

test('a command outside the table enforces no rule', () => {
  assert.equal(answer('list-packages', 'NR-01'), false);
  assert.equal(answer('check safechain', 'NR-01'), false);
});

test('a content comparison does not claim the rule about check entry points', () => {
  assert.equal(answer('check vendored-origin', 'NR-42'), false);
  assert.equal(answer('check vendored-origin', 'NR-42a'), true);
});

test('VENDR-01 is claimed by each command that prints one of its sub-rules, and the retired NR-42, 42b, 42c by none', () => {
  for (const command of ['check scripts', 'check cel', 'check vendored-origin', 'sync vendored']) {
    assert.equal(answer(command, 'VENDR-01'), true, command);
  }
  assert.equal(answer('sync vendored', 'VENDR-01', ['--digest']), false);
  assert.equal(answer('bump vendored', 'VENDR-01'), false);
  for (const id of ['NR-42', 'NR-42b', 'NR-42c']) {
    for (const command of Object.keys(ENFORCED_RULES))
      assert.equal(ENFORCED_RULES[command]?.includes(id as RuleId), false);
  }
});

/**
 * A rule of a book written with a `## Check` section (DISTR-, VENDR-) has no checked-by: its Check section names the
 * command instead. A rule that `check --rule <ID> --json` decides has no Check section: that command is its check.
 */
function assertBookRuleNamesCommand(id: RuleId, command: string): void {
  const file = fileURLToPath(new URL(`../../../${ruleFile(id)}`, import.meta.url));
  assert.ok(existsSync(file), `${command} lists ${id}, which has no file in the rule books`);
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text.split('\n---')[0] ?? '', /^tag: RETIRED$/m, `${command} lists ${id}, which is retired`);
  if (jsonDecidesRule(id)) return;

  const check = text.split(/^## Check$/m)[1] ?? '';
  assert.ok(
    check.includes(`./fhevm-npm-cli ${command}`),
    `${command} lists ${id}, whose ## Check section does not name ./fhevm-npm-cli ${command}`,
  );
}

test('check --rule --json decides the rules of the books it covers that have a decider, and no other rule', () => {
  // DISTR-02 to DISTR-05 have a CEL rule and no TypeScript decider: the CEL rule decides them.
  for (const id of [
    'TOPOR-01',
    'TOPOR-06',
    'VENDR-01',
    'VENDR-03',
    'VERSR-01',
    'VERSR-04',
    'DISTR-01',
    'DISTR-04',
    'DISTR-12',
    'PKGFR-01',
    'PKGFR-05',
    'LOCKR-01',
    'LOCKR-05',
    'GENER-01',
    'LIVER-01',
    'LIVER-05',
    'DEPLR-01',
    'DEPLR-04',
    'PAYLR-01',
    'PAYLR-02',
    'PAYLR-04',
    'CONSR-01',
    'CONSR-04',
    'TOOLR-01',
    'TOOLR-06',
    'DEPSR-01',
    'DEPSR-05',
    'PUBAPIR-01',
    'PUBAPIR-02',
    'DOCSR-01',
    'DOCSR-04',
  ])
    assert.equal(jsonDecidesRule(id), true, id);
  for (const id of [
    'VENDR-99',
    'VERSR-99',
    'DISTR-99',
    'PKGFR-99',
    'LOCKR-99',
    'GENER-99',
    'LIVER-99',
    'DEPLR-99',
    'PAYLR-99',
    'CONSR-99',
    'TOOLR-99',
    'DEPSR-99',
    'PUBAPIR-99',
    'DOCSR-99',
    'R-01',
    'NR-07',
    'TOPOR-01.2',
  ])
    assert.equal(jsonDecidesRule(id), false, id);
});

test('every rule of the table is a live rule checked by a script', () => {
  const entries = new Map(readRuleEntries().map((entry) => [entry.id, entry]));
  for (const [command, ids] of Object.entries(ALL_ENFORCED_RULES)) {
    for (const id of ids) {
      if (
        id.startsWith('TOPOR-') ||
        id.startsWith('DISTR-') ||
        id.startsWith('VENDR-') ||
        id.startsWith('VERSR-') ||
        id.startsWith('LOCKR-') ||
        id.startsWith('PKGFR-')
      ) {
        assertBookRuleNamesCommand(id, command);
        continue;
      }
      const entry = entries.get(id);
      assert.ok(entry, `${command} lists ${id}, which has no file in the rule books`);
      assert.notEqual(entry.tag, 'RETIRED', `${command} lists ${id}, which is retired`);
      assert.equal(entry.check, 'script', `${command} lists ${id}, whose front matter says check: ${entry.check}`);
      assert.ok(entry.checkedBy, `${command} lists ${id}, which has no checked-by`);
    }
  }
});

test('every checked-by that names this CLI names a command of the table that lists the rule', () => {
  for (const entry of readRuleEntries()) {
    if (entry.checkedBy === undefined || !entry.checkedBy.startsWith(LAUNCHER)) continue;
    const command = commandOf(entry.checkedBy);
    assert.ok(
      ALL_ENFORCED_RULES[command]?.includes(entry.id as RuleId),
      `${entry.id} says checked-by: ${entry.checkedBy}, but ENFORCED_RULES['${command}'] does not list it`,
    );
  }
});

test('every checked-by that reaches fhevm-npm goes through the launcher', () => {
  for (const entry of readRuleEntries()) {
    if (entry.checkedBy === undefined || !entry.checkedBy.includes('fhevm-npm')) continue;
    assert.ok(
      entry.checkedBy.startsWith(LAUNCHER),
      `${entry.id} says checked-by: ${entry.checkedBy}; use ${LAUNCHER}<command>`,
    );
  }
});

test('a rule that a check enforces only with an option names that option in its checked-by', () => {
  const entries = new Map(readRuleEntries().map((entry) => [entry.id, entry]));
  for (const [command, rules] of Object.entries(ALL_REQUIRED_OPTIONS)) {
    for (const [id, options] of Object.entries(rules)) {
      const checkedBy = entries.get(id)?.checkedBy ?? '';
      if (commandOf(checkedBy) !== command) continue;
      for (const option of options?.given ?? [])
        assert.ok(optionsOf(checkedBy).includes(`--${option}`), `${id}: ${checkedBy}`);
    }
  }
});

test('every rule ID a violation reports is a live rule', () => {
  const live = new Set(
    readRuleEntries()
      .filter((entry) => entry.tag !== 'RETIRED')
      .map((entry) => entry.id),
  );
  let found = 0;
  for (const [source, text] of readSources()) {
    // Any quote, and any text after NR-, so that a malformed ID such as NR-4 or NR-42A is caught too.
    for (const match of text.matchAll(RULE_ID_IN_QUOTES)) {
      found += 1;
      const id = match[1] ?? '';
      if (id.startsWith('VERSR-') || id.startsWith('LOCKR-')) {
        const file = fileURLToPath(new URL(`../../../${ruleFile(id as RuleId)}`, import.meta.url));
        assert.ok(existsSync(file), `${source} reports ${id}, which has no file in the rule books`);
        assert.doesNotMatch(
          readFileSync(file, 'utf8').split('\n---')[0] ?? '',
          /^tag: RETIRED$/m,
          `${source} reports ${id}, which is retired`,
        );
        continue;
      }
      assert.ok(live.has(id), `${source} reports ${id}, which is not a live rule`);
    }
  }
  assert.ok(found > 50, `found only ${found} rule IDs in the sources; the scan is broken`);
});

/** The sources that can report a rule ID: everything but the table itself. */
function readSources(): ReadonlyMap<string, string> {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const topLevel = readdirSync(root).filter((file) => file.endsWith('.ts') && file !== 'enforced-rules.ts');
  const files = [...topLevel, ...['base', 'commands'].flatMap((folder) => readTsFiles(join(root, folder), folder))];
  return new Map(files.map((file) => [file, readFileSync(join(root, file), 'utf8')]));
}

function readTsFiles(folder: string, relative: string): readonly string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? readTsFiles(join(folder, entry.name), `${relative}/${entry.name}`)
      : entry.name.endsWith('.ts')
        ? [`${relative}/${entry.name}`]
        : [],
  );
}

/**
 * The commands that print the violations of each file that reports a rule ID. A file that starts
 * reporting rule IDs must be added here, so that the test below sees every printed ID.
 */
const PRINTED_BY: Readonly<Record<string, readonly string[]>> = {
  'base/checks/consumer-lockfiles.ts': ['check consumer-lockfiles'],
  // TOPOR-02 names the owners of some loader rejections; check --rule TOPOR-02 prints its own lines only.
  'base/checks/path-forms.ts': [],
  // The deciders of the Vendoring book route findings of older IDs to a sub-rule; check --rule prints the sub-rule.
  'base/checks/vendoring-rules.ts': [],
  // The same for the Versioning book: check --rule prints the VERSR sub-rule of each finding.
  'base/checks/versioning-rules.ts': [],
  // The same for the Lockfiles book: check --rule prints the LOCKR sub-rule of each finding.
  'base/checks/lockfiles-rules.ts': [],
  // The Generations book's decider: it routes the findings of the generation checks to GENER sub-rules.
  'base/checks/generations-rules.ts': [],
  // The same for the package.json fields book: check --rule prints the PKGFR sub-rule of each finding.
  'base/checks/package-json-rules.ts': [],
  'base/checks/makefile-installs.ts': ['check makefile-installs'],
  'base/checks/safechain-exclusions.ts': ['check safechain-exclusions'],
  // `check --rule <ID>` prints the ID it was given: the rule is the argument, not a table entry.
  'commands/check-rule.ts': [],
  'base/checks/fhetest-consistency.ts': ['check fhetest-consistency'],
  'base/checks/fhetest-deployments.ts': ['check fhetest-deployments'],
  'commands/check-fhetest-deployments.ts': ['check fhetest-deployments'],
  'base/checks/host-contract-versions.ts': ['check host-contract-versions'],
  'commands/check-host-contract-versions.ts': ['check host-contract-versions'],
  'base/checks/lockfile-registry.ts': ['check lockfiles'],
  'commands/check-fhevm-chains-origin.ts': ['check fhevm-chains-origin'],
  'base/checks/dependencies.ts': ['check dependencies'],
  'base/checks/docs.ts': ['check docs'],
  'base/checks/env-vars.ts': ['check env-vars'],
  'base/checks/extraneous.ts': ['check extraneous'],
  'base/checks/installed-optionals.ts': ['check installed-optionals'],
  'base/checks/forge-std-chains.ts': ['check forge-std-chains'],
  'base/checks/foundry.ts': ['check foundry'],
  'base/checks/generation-parity.ts': ['check generation-parity'],
  'base/checks/generations.ts': ['check generations'],
  'base/checks/inventory.ts': ['check manifest-coverage'],
  'base/checks/lint-policy.ts': ['check lint-policy'],
  'base/checks/lockfiles.ts': ['check lockfiles'],
  'base/checks/package-json-paths.ts': ['check package-json-paths'],
  'base/checks/package-json.ts': ['check package-json'],
  // Invoked only by `check --rule PAYLR-*` (no dedicated ENFORCED_RULES subcommand).
  'base/checks/payload-contents-rules.ts': [],
  'base/checks/pinned-dependencies.ts': ['check pinned-dependencies'],
  'base/checks/published-files.ts': ['check published-files'],
  'base/checks/scripts.ts': ['check scripts'],
  'base/checks/test-ports.ts': ['check test-ports'],
  'base/checks/tsc-mode.ts': ['check tsc-mode'],
  'base/checks/tsconfig-paths.ts': ['check tsconfig-paths'],
  'base/checks/vendored.ts': ['check vendored-origin'],
  'base/checks/workspaces.ts': ['check workspaces'],
  // path-status cites the rules behind each reason; it enforces none of them.
  'base/path-status.ts': [],
  'base/publish-check.ts': ['publish check', 'publish rehearse'],
  'base/sync-vendored.ts': ['sync vendored', 'bump vendored'],
  'base/version-check.ts': ['version check', 'version apply'],
  'base/versions.ts': ['version check', 'version apply'],
  'commands/check-json-schemas.ts': ['check json-schemas'],
  'commands/check-md-links.ts': ['check md-links'],
  'commands/sync-pinned.ts': ['sync pinned'],
};

test('every rule ID a command prints is listed under that command', () => {
  const missing: string[] = [];
  for (const [source, text] of readSources()) {
    const ids = [...text.matchAll(RULE_ID_IN_QUOTES)].map((match) => match[1] ?? '');
    if (ids.length === 0) continue;
    const commands = PRINTED_BY[source];
    assert.ok(commands, `${source} reports ${[...new Set(ids)].join(', ')}; add it to PRINTED_BY`);
    for (const command of commands) {
      for (const id of new Set(ids)) {
        if (!ENFORCED_RULES[command]?.includes(id as RuleId)) missing.push(`'${command}': ${id} (${source})`);
      }
    }
  }
  assert.deepEqual(missing, []);
  const reporting = new Set(
    [...readSources()].filter(([, text]) => text.match(RULE_ID_IN_QUOTES) !== null).map(([source]) => source),
  );
  const stale = Object.keys(PRINTED_BY).filter((source) => !reporting.has(source));
  assert.deepEqual(stale, [], 'PRINTED_BY lists files that report no rule ID; remove them');
});

test('generate exports --check names DISTR-01, and passes on the workspace', () => {
  // It was the last check that no rule named; checkWithoutRule's own test keeps the loud failure covered.
  const manifest = fileURLToPath(
    new URL('../../../host-contracts-cleartext/v14/export.manifest.json', import.meta.url),
  );
  const result = spawnSync(process.execPath, [CLI, 'generate', 'exports', manifest, '--check'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /no rule names it/);
  assert.equal(answer('generate exports', 'DISTR-01', ['--check']), true);
  assert.equal(answer('generate exports', 'DISTR-01'), false, 'a write is not a check');
});

test('a global rule can be enforced too: check md-links enforces R-07', () => {
  assert.equal(answer('check md-links', 'R-07'), true);
  assert.equal(answer('check md-links', 'R-99'), false);
});

test('a run is a check when it is under check, is version or publish check, or writes nothing with --check', () => {
  // A made-up check: a real one fails this line the day a rule names it.
  assert.match(checkWithoutRule('check no-such-rule', false) ?? '', /'check no-such-rule' is a check/);
  assert.equal(checkWithoutRule('check safechain', false), undefined, 'check safechain has NR-110');
  assert.equal(checkWithoutRule('check lint-policy', false), undefined, 'check lint-policy has NR-89');
  assert.equal(checkWithoutRule('generate exports', true), undefined, 'generate exports --check has DISTR-01');
  assert.equal(checkWithoutRule('generate exports', false), undefined, 'a write is not a check');
  assert.equal(
    checkWithoutRule('generate chain-constants', true),
    undefined,
    'generate chain-constants --check has NR-91',
  );
  assert.equal(checkWithoutRule('sync hh-v2-constants', true), undefined, 'sync hh-v2-constants --check has NR-88');
  assert.equal(checkWithoutRule('list-packages', false), undefined);
  assert.equal(checkWithoutRule('check names', false), undefined, 'check names has rules');
  assert.equal(checkWithoutRule('version check', false), undefined, 'version check has rules');
});

test('a check fails loudly when a rule it lists has no entry file, or a retired one', () => {
  const missing = (): RuleFileState => 'missing';
  const retired = (): RuleFileState => 'retired';
  assert.match(
    missingRuleFiles('check md-links', missing) ?? '',
    /'check md-links' enforces R-07, but rules\/global\/rules\/entries\/R-07\.md does not exist/,
  );
  assert.match(missingRuleFiles('check names', retired) ?? '', /enforces TOPOR-04, but .*TOPOR-04\.md is retired/);
  assert.equal(
    missingRuleFiles('check md-links', () => 'live'),
    undefined,
  );
  assert.equal(missingRuleFiles('list-packages', missing), undefined, 'a command that lists no rule');
});

test('every rule the table lists has a live entry file in this repository', () => {
  for (const command of Object.keys(ALL_ENFORCED_RULES)) {
    assert.equal(missingRuleFiles(command, undefined, ALL_ENFORCED_RULES), undefined, command);
  }
});

test('a rule id names its book: NR- the npm rules, FR- the forge-fhevm-std rules, VERSR- the versioning rules, R- the global rules', () => {
  assert.equal(ruleFile('NR-94'), 'rules/fhevm-npm/rules/entries/NR-94.md');
  assert.equal(ruleFile('FR-44' as RuleId), 'rules/forge-fhevm-std/rules/entries/FR-44.md');
  assert.equal(ruleFile('R-01'), 'rules/global/rules/entries/R-01.md');
  assert.equal(ruleFile('DISTR-01' as RuleId), 'fhevm-npm/rules/distribution/rules/entries/DISTR-01.md');
  assert.equal(ruleFile('VERSR-04' as RuleId), 'fhevm-npm/rules/versioning/rules/entries/VERSR-04.md');
  assert.equal(ruleFileState('VERSR-04' as RuleId), 'live');
});

test('the Versioning commands answer for the VERSR rules, not the retired NR-36, NR-37 and NR-38', () => {
  assert.equal(answer('version check', 'VERSR-01'), true);
  assert.equal(answer('version check', 'VERSR-02'), true);
  assert.equal(answer('version apply', 'VERSR-04'), true);
  assert.equal(answer('check cel', 'VERSR-01'), true);
  assert.equal(answer('publish check', 'VERSR-03'), true);
  for (const id of ['NR-36', 'NR-37', 'NR-38']) {
    for (const [command, ids] of Object.entries(ENFORCED_RULES))
      assert.ok(!ids.includes(id as RuleId), `${command} ${id}`);
  }
});
