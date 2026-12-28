import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { type RepoRulesPlugin, collectPluginCommands } from './plugins/contract.ts';

/**
 * The rules that each command enforces, from rules/fhevm-npm/rules/, rules/forge-fhevm-std/rules/,
 * rules/global/rules/, rules/distribution/rules/ or rules/vendoring/rules/, keyed by the command path as typed after `fhevm-npm`.
 * `<command> --rule-id <ID>` answers from this table: exit 0 when the command lists the ID, 1 otherwise. A
 * rule's `checked-by` names one of these commands, and the registry script proves the link by asking that command.
 *
 * A command that is not a key enforces no rule. A command lists every rule whose ID its violations
 * print, so `--rule-id` answers "this command checks this rule, at least partly"; the rule's
 * checked-by names the command that checks its core.
 */
export const ENFORCED_RULES: Readonly<Record<string, readonly RuleId[]>> = {
  'check names': ['TOPOR-04'],
  'check workspaces': ['NR-32'],
  'check package-json': ['NR-08', 'NR-09', 'NR-10', 'NR-11', 'NR-13', 'NR-53'],
  'check package-json-paths': ['NR-07'],
  'check tsconfig-paths': ['NR-06'],
  'check tsc-mode': ['NR-14'],
  'check test-ports': ['NR-92'],
  'check env-vars': ['R-10'],
  'check dependencies': ['NR-15', 'NR-16', 'NR-18', 'NR-20', 'NR-31', 'NR-32', 'NR-33', 'NR-34', 'NR-35'],
  'check generations': ['NR-22', 'NR-23', 'NR-24', 'NR-25', 'NR-26'],
  'check generation-parity': ['NR-27'],
  'check foundry': ['NR-29', 'NR-30'],
  // NR-55: a script required of the dev owner of a payload that has none, or more than one.
  'check scripts': [
    'NR-43',
    'NR-43a',
    'NR-43b',
    'NR-43c',
    'NR-44',
    'NR-45',
    'NR-46',
    'NR-47',
    'NR-54',
    'NR-55',
    'NR-62',
    'VENDR-01',
  ],
  'check lockfiles': ['NR-64', 'NR-113'],
  'check extraneous': ['NR-65'],
  'check installed-optionals': ['NR-93'],
  'check forge-std-chains': ['NR-91'],
  'check fhevm-chains-origin': ['NR-95'],
  'check fhetest-deployments': ['NR-111'],
  'check fhetest-consistency': ['NR-112'],
  'check host-contract-versions': ['NR-114'],
  'check safechain': ['NR-110'],
  'check makefile-installs': ['LOCKR-04'],
  'check safechain-exclusions': ['LOCKR-05'],
  'check docs': ['NR-99', 'NR-106', 'R-09'],
  // NR-91 for the generated copy: `--check` compares common-vendored/src/fhevm-chains.ts with the config.
  'generate chain-constants': ['NR-91'],
  'check consumer-lockfiles': ['NR-66'],
  'check manifest-coverage': ['NR-70', 'NR-71', 'NR-72', 'NR-73'],
  'check json-schemas': ['NR-74', 'NR-87'],
  'check cel': ['NR-01', 'NR-02', 'NR-03', 'NR-04', 'NR-05', 'NR-40', 'NR-55', 'VENDR-01', 'VERSR-01'],
  'check lint-policy': ['NR-89'],
  'check md-links': ['R-07'],
  // NR-53: README.md and LICENSE in `files`; `check package-json` checks the license and the LICENSE file.
  'check published-files': ['NR-52', 'NR-53'],
  'check pinned-dependencies': ['NR-21'],
  'check vendored-origin': ['NR-42a', 'VENDR-01'],
  // DISTR-01: the generated index and consumer tests follow export.manifest.json, which an npm-published payload
  // must give its consumer tests.
  'generate exports': ['DISTR-01'],
  // DISTR-06: the publish guard precedes every write to npmjs.com in .github/workflows/.
  'check distribution guards': ['DISTR-06'],
  'check distribution npm-equals-git': ['DISTR-07'],
  'check distribution exists': ['DISTR-08'],
  'check distribution npm': ['DISTR-09'],
  'check distribution soldeer': ['DISTR-10'],
  'check distribution git': ['DISTR-11'],
  'check distribution git-sync': ['DISTR-12'],
  'sync vendored': ['NR-42a', 'NR-42d', 'VENDR-01'],
  'sync package-json': ['PKGFR-04'],
  'sync pinned': ['NR-21'],
  'sync hh-v2-constants': ['NR-88'], // hh-v2-constants
  'sync forge-std-doc': ['NR-94', 'NR-109', 'FR-44'],
  'sync doc-versions': ['NR-103'],
  'sync error-pages': ['NR-107'],
  'bump vendored': ['NR-42a'],
  'version check': ['VERSR-01', 'VERSR-02'],
  'version apply': ['VERSR-01', 'VERSR-02', 'VERSR-04'],
  'publish check': ['VERSR-03', 'NR-63'],
  'publish rehearse': ['VERSR-03', 'NR-63'],
  'test-consumer': ['NR-17', 'NR-56', 'NR-57', 'NR-59', 'NR-60'],
};

/**
 * The options, by commander key, that a command needs to enforce one of its rules: `given` must all be
 * set to a non-empty value, `absent` must all be unset, because they turn the check off. `--rule-id`
 * answers yes for such a rule only then, and a checked-by naming that command names the `given` ones.
 */
export const REQUIRED_OPTIONS: Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>> = {
  // --digest prints the upstream digest instead of checking the copies. NR-42d needs the fetch that --check
  // skips, and --ci leaves the private upstream unread.
  'sync vendored': {
    'NR-42a': { given: ['check'], absent: ['digest'] },
    'NR-42d': { given: [], absent: ['check', 'digest', 'ci'] },
    // VENDR-01.2: --digest reads only the pinned copies.
    'VENDR-01': { given: [], absent: ['digest'] },
  },
  'sync package-json': { 'PKGFR-04': { given: ['check'] } },
  'sync pinned': { 'NR-21': { given: ['check'] } },
  'generate chain-constants': { 'NR-91': { given: ['check'] } },
  'generate exports': { 'DISTR-01': { given: ['check'] } },
  'sync hh-v2-constants': { 'NR-88': { given: ['check'] } }, // hh-v2-constants
  'sync doc-versions': { 'NR-103': { given: ['check'] } },
  'sync error-pages': { 'NR-107': { given: ['check'] } },
  // Without --check, the command writes scaffolds and accepted reviews.
  'sync forge-std-doc': {
    'NR-94': { given: ['check'] },
    'NR-109': { given: ['check'] },
    'FR-44': { given: ['check'] },
  },
};

export type RequiredOptions = { readonly given: readonly string[]; readonly absent?: readonly string[] };

/**
 * The ID of a rule of rules/fhevm-npm/rules/, as `NR-01` or `NR-42a`, of rules/forge-fhevm-std/rules/, as
 * `FR-07`, of rules/global/rules/, as `R-07`, of rules/distribution/rules/, as `DISTR-01`, or of
 * rules/vendoring/rules/, as `VENDR-01`.
 */
export type RuleId =
  | `NR-${string}`
  | `FR-${string}`
  | `R-${string}`
  | `TOPOR-${string}`
  | `DISTR-${string}`
  | `VERSR-${string}`
  | `VENDR-${string}`
  | `LOCKR-${string}`
  | `PKGFR-${string}`;

/** Commands outside the `check` group that only read, and so are checks too. */
export const READ_ONLY_CHECKS: ReadonlySet<string> = new Set(['version check', 'publish check']);

/** Merge core `ENFORCED_RULES` with rules declared by plugin CLI commands. */
export function mergePluginEnforcedRules(
  plugins: readonly RepoRulesPlugin[],
): Readonly<Record<string, readonly RuleId[]>> {
  const merged: Record<string, readonly RuleId[]> = { ...ENFORCED_RULES };
  for (const { pluginName, commandPath, definition } of collectPluginCommands(plugins)) {
    if (definition.enforcedRules === undefined || definition.enforcedRules.length === 0) continue;
    if (Object.hasOwn(merged, commandPath)) {
      throw new Error(`plugin '${pluginName}' collides with core ENFORCED_RULES key '${commandPath}'`);
    }
    merged[commandPath] = definition.enforcedRules;
  }
  return merged;
}

/** Merge core `REQUIRED_OPTIONS` with option conditions declared by plugin CLI commands. */
export function mergePluginRequiredOptions(
  plugins: readonly RepoRulesPlugin[],
): Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>> {
  const merged: Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>> = { ...REQUIRED_OPTIONS };
  for (const { pluginName, commandPath, definition } of collectPluginCommands(plugins)) {
    if (definition.requiredOptions === undefined) continue;
    if (Object.hasOwn(merged, commandPath)) {
      throw new Error(`plugin '${pluginName}' collides with core REQUIRED_OPTIONS key '${commandPath}'`);
    }
    merged[commandPath] = definition.requiredOptions;
  }
  return merged;
}

/**
 * Says why a run must fail when it is a check that no rule names, or undefined. A run is a check when
 * its command is under `check`, is one of READ_ONLY_CHECKS, or runs with `--check`; a check without a
 * rule enforces something nobody wrote down, so it fails until a rule says what it enforces.
 */
export function checkWithoutRule(
  commandPath: string,
  checkMode: boolean,
  table: Readonly<Record<string, readonly RuleId[]>> = ENFORCED_RULES,
): string | undefined {
  const isCheck = commandPath.startsWith('check ') || READ_ONLY_CHECKS.has(commandPath) || checkMode;
  if (!isCheck || (table[commandPath]?.length ?? 0) > 0) return undefined;
  const shown = checkMode ? `${commandPath} --check` : commandPath;
  return (
    `🛑 '${shown}' is a check, but no rule names it. Add a rule to a rule book under rules/ with ` +
    `checked-by: ./fhevm-npm-cli ${shown}, and list it under '${commandPath}' in fhevm-npm/enforced-rules.ts.`
  );
}

/** Whether a rule has an entry file, and whether that entry is retired. */
export type RuleFileState = 'live' | 'retired' | 'missing';

/**
 * The entry file of a rule, relative to the repository root: the npm book for NR-, the forge-fhevm-std book
 * for FR-, the distribution book for DISTR-, the vendoring book for VENDR-, the versioning book for VERSR-, the global
 * one for R-.
 */
export function ruleFile(id: RuleId): string {
  if (id.startsWith('NR-')) return `rules/fhevm-npm/rules/entries/${id}.md`;
  if (id.startsWith('TOPOR-')) return `fhevm-npm/rules/topology/rules/entries/${id}.md`;
  if (id.startsWith('DISTR-')) return `fhevm-npm/rules/distribution/rules/entries/${id}.md`;
  if (id.startsWith('VENDR-')) return `fhevm-npm/rules/vendoring/rules/entries/${id}.md`;
  if (id.startsWith('VERSR-')) return `fhevm-npm/rules/versioning/rules/entries/${id}.md`;
  if (id.startsWith('LOCKR-')) return `fhevm-npm/rules/lockfiles/rules/entries/${id}.md`;
  if (id.startsWith('PKGFR-')) return `fhevm-npm/rules/package-json/rules/entries/${id}.md`;
  if (id.startsWith('FR-')) return `rules/forge-fhevm-std/rules/entries/${id}.md`;
  return `rules/global/rules/entries/${id}.md`;
}

/**
 * Reads the entry file of a rule in the repository that holds this tool, not under the workspace root a
 * run is given: the table and the rule books it names live together.
 */
export function ruleFileState(id: RuleId): RuleFileState {
  const path = fileURLToPath(new URL(`../../${ruleFile(id)}`, import.meta.url));
  if (!existsSync(path)) return 'missing';
  return /^tag: ["']?RETIRED["']?$/m.test(readFileSync(path, 'utf8').split('\n---')[0] ?? '') ? 'retired' : 'live';
}

/**
 * Says why a run must fail when the command lists a rule whose entry file is missing or retired, or
 * undefined. A check that claims a rule nobody can read enforces nothing anyone agreed on.
 */
export function missingRuleFiles(
  commandPath: string,
  stateOf: (id: RuleId) => RuleFileState = ruleFileState,
  table: Readonly<Record<string, readonly RuleId[]>> = ENFORCED_RULES,
): string | undefined {
  const problems = (table[commandPath] ?? []).flatMap((id) => {
    const state = stateOf(id);
    return state === 'live'
      ? []
      : [`${id}, but ${ruleFile(id)} ${state === 'missing' ? 'does not exist' : 'is retired'}`];
  });
  if (problems.length === 0) return undefined;
  return (
    `🛑 '${commandPath}' enforces ${problems.join('; and ')}. Restore the rule, or remove it from ` +
    `'${commandPath}' in fhevm-npm/enforced-rules.ts.`
  );
}
