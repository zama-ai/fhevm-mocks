import type { Command } from 'commander';

import {
  ENFORCED_RULES,
  READ_ONLY_CHECKS,
  REQUIRED_OPTIONS,
  type RequiredOptions,
  type RuleId,
} from './enforced-rules.ts';
import { type RepoRulesPlugin, collectPluginCommands } from './plugins/contract.ts';

export const MAX_SUMMARY_LENGTH = 120;

export type DocumentedCommand = {
  readonly path: string;
  readonly command: Command;
};

type CommandWithAction = Command & { readonly _actionHandler?: unknown };

/**
 * True when a command has its own action handler (covers runnable groups such as `check --rule`).
 * Relies on Commander 14's internal `_actionHandler` property (guarded by the live `paths.has('check')` test).
 */
function hasOwnAction(command: Command): boolean {
  return (
    (command as CommandWithAction)._actionHandler !== null &&
    (command as CommandWithAction)._actionHandler !== undefined
  );
}

/**
 * Walks one Commander tree and collects every documented command: every leaf command and every non-leaf group
 * that registers its own `.action()` (such as `check` with `--rule <id>`), skipping Commander's implicit `help`.
 */
export function collectDocumentedCommands(root: Command, prefix: readonly string[] = []): readonly DocumentedCommand[] {
  const collected: DocumentedCommand[] = [];

  const visit = (group: Command, path: readonly string[]): void => {
    for (const child of group.commands) {
      if (child.name() === 'help') continue;
      const childPath = [...path, child.name()];
      const isLeaf = child.commands.length === 0;
      if (isLeaf || hasOwnAction(child)) {
        collected.push({ path: childPath.join(' '), command: child });
      }
      if (!isLeaf) {
        visit(child, childPath);
      }
    }
  };

  visit(root, prefix);
  return collected;
}

export type ExitCodes = Readonly<Record<number, string>>;

/** Global convention note rendered in `fhevm-npm` help/catalog output. */
export const GLOBAL_USAGE_EXIT_NOTE = 'Usage errors (unknown command or option, missing argument) exit 1.';

/** Usage-error convention note for `test-engine` (which uses exitOverride and returns 2). */
export const TEST_ENGINE_USAGE_EXIT_NOTE = 'Usage errors (unknown command or option, missing argument) exit 2.';

/** Global glossary hint explaining how to resolve ALL-CAPS rule and definition IDs. */
export const GLOSSARY_HINT =
  '\nGlossary: look up any ALL-CAPS rule or definition ID (e.g. VERSD-01, DISTD-06) with "fhevm-npm reg <ID>".\n';

/** Formats a command's `terms` definition IDs for `--help` output. */
export function formatTermsHelp(terms: readonly string[]): string {
  return `\nTerms: ${terms.join(', ')} (look up with: fhevm-npm reg <ID>)`;
}

/** Formats a command's `exitCodes` map plus usage note for `--help` output. */
export function formatExitCodesHelp(exitCodes: ExitCodes, usageNote: string = GLOBAL_USAGE_EXIT_NOTE): string {
  const lines = Object.entries(exitCodes)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([code, meaning]) => `  ${code}: ${meaning}`);
  return `\nExit codes:\n${lines.join('\n')}\n  ${usageNote}\n`;
}

export type MaxCommandEffects = {
  readonly writes: WriteScope;
  readonly network: boolean;
};

const WRITE_RANK: Readonly<Record<WriteScope, number>> = {
  none: 0,
  local: 1,
  remote: 2,
};

/** Computes the worst-case `{ writes, network }` profile across base effects and all `flagOverrides`. */
export function maxEffects(effects: CommandEffects): MaxCommandEffects {
  let writes: WriteScope = effects.writes;
  let network = effects.network;
  for (const override of Object.values(effects.flagOverrides ?? {})) {
    if (override.writes !== undefined && WRITE_RANK[override.writes] > WRITE_RANK[writes]) {
      writes = override.writes;
    }
    if (override.network === true) {
      network = true;
    }
  }
  return { writes, network };
}

/** Formats a command's `Effects:` block (multi-line when `flagOverrides` exist) for `--help` and `commands <path>`. */
export function formatEffectsHelp(effects: CommandEffects): string {
  const base = [`writes:${effects.writes}`, `network:${effects.network ? 'yes' : 'no'}`];
  if (effects.interactive === true) base.push('interactive:yes');
  const lines = [`Effects: ${base.join(' | ')}`];
  for (const [flag, over] of Object.entries(effects.flagOverrides ?? {})) {
    const parts: string[] = [];
    if (over.writes !== undefined) parts.push(`writes:${over.writes}`);
    if (over.network !== undefined) parts.push(`network:${over.network ? 'yes' : 'no'}`);
    if (parts.length > 0) {
      lines.push(`  with ${flag}: ${parts.join(', ')}`);
    }
  }
  return lines.join('\n');
}

/** Attaches formatted `Effects:`, `Terms:` (when declared), and `Exit codes:` help text to every documented command. */
export function attachExitCodesHelp(
  root: Command,
  prefix: readonly string[] = [],
  usageNote: string = GLOBAL_USAGE_EXIT_NOTE,
  metadata: Readonly<Record<string, CommandMetadata>> = COMMAND_METADATA,
): void {
  for (const { path, command } of collectDocumentedCommands(root, prefix)) {
    const entry = metadata[path];
    if (entry === undefined) continue;
    command.addHelpText('after', `\n${formatEffectsHelp(entry.effects)}`);
    if (entry.terms !== undefined && entry.terms.length > 0) {
      command.addHelpText('after', formatTermsHelp(entry.terms));
    }
    command.addHelpText('after', formatExitCodesHelp(entry.exitCodes, usageNote));
  }
}

export const EXIT_CHECK: ExitCodes = {
  0: 'check passed (no findings)',
  1: 'findings reported',
  2: 'error (manifest/config unreadable or uncaught error)',
};

export const EXIT_DECIDABLE_CHECK: ExitCodes = {
  0: 'holds / check passed',
  1: 'findings reported',
  2: 'undecided (unreachable destination, missing prerequisite, or error)',
};

export const EXIT_ACTION: ExitCodes = {
  0: 'succeeded',
  1: 'failed / refused',
  2: 'error (manifest unreadable or uncaught error)',
};

export type WriteScope = 'none' | 'local' | 'remote';

export type EffectOverride = {
  readonly writes?: WriteScope;
  readonly network?: boolean;
};

/**
 * Declared side-effect profile of a command.
 * `writes: 'none'` for `check *` and `READ_ONLY_CHECKS` is cross-checked by `metadataViolations`;
 * all other effect flags are declared metadata, not runtime-proven.
 */
export type CommandEffects = {
  /** Workspace/remote mutation scope (`'none'` allows temp-dir scratch only). */
  readonly writes: WriteScope;
  readonly network: boolean;
  /** True when the command prompts on stdin unless a non-interactive flag is passed. */
  readonly interactive?: boolean;
  /** Mode overrides when specific flags are passed (e.g. `--check`, `--dry-run`). */
  readonly flagOverrides?: Readonly<Record<string, EffectOverride>>;
  /** Extra clarification for step-dependent or multi-mode commands. */
  readonly notes?: string;
};

export type CommandOwner = 'core' | 'repo-plugin';

export type CommandMetadata = {
  readonly owner: CommandOwner;
  /** Required when `owner === 'repo-plugin'`: the handler key registered on `RepoRulesPlugin`. */
  readonly pluginHandler?: string;
  readonly effects: CommandEffects;
  readonly exitCodes: ExitCodes;
  /** Optional `reg` definition IDs for domain terms used in `--help` (rendered as a `Terms:` footer). */
  readonly terms?: readonly string[];
};

const READ_ONLY_OFFLINE: CommandEffects = { writes: 'none', network: false };
const READ_ONLY_NETWORK: CommandEffects = { writes: 'none', network: true };
const LOCAL_WRITE_WITH_CHECK: CommandEffects = {
  writes: 'local',
  network: false,
  flagOverrides: { '--check': { writes: 'none' } },
};
const LOCAL_WRITE_NETWORK_WITH_CHECK: CommandEffects = {
  writes: 'local',
  network: true,
  flagOverrides: { '--check': { writes: 'none' } },
};

/**
 * Bidirectionally validated metadata for every documented command (core leaves, runnable groups, and `test-engine *`).
 * `cli-help-contract.test.ts` fails if any documented command is missing here or if any key names no command.
 */
export const COMMAND_METADATA: Readonly<Record<string, CommandMetadata>> = {
  // Runnable group: `check --rule <ID>`
  check: {
    owner: 'core',
    effects: {
      writes: 'none',
      network: true,
      notes: 'Offline for most rules; DISTR-08..12, LOCKR-05, VENDR-03, and LIVER-* read the network, read-only.',
    },
    exitCodes: EXIT_DECIDABLE_CHECK,
  },

  // `check *` offline commands
  'check names': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check dependencies': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check pinned-dependencies': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check package-json': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check package-json-paths': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check workspaces': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check generations': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['GENED-01', 'GENED-02'],
  },
  'check extraneous': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check installed-optionals': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check docs': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check forge-std-chains': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['LIVED-01', 'LIVED-02'],
  },
  'check distribution guards': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-01', 'DISTD-15'],
  },
  'check distribution npm-equals-git': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-04', 'DISTD-06', 'DISTD-09'],
  },
  'check distribution exists': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-01'],
  },
  'check distribution git-sync': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-06', 'DISTD-10', 'DISTD-11', 'DISTD-12', 'DISTD-13'],
  },
  'check distribution npm': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-04', 'DISTD-06', 'VERSD-05'],
  },
  'check distribution soldeer': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-06', 'VERSD-05'],
  },
  'check distribution git': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-06', 'DISTD-09', 'DISTD-16', 'VERSD-05'],
  },
  'check generation-parity': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['GENED-01', 'GENED-02'],
  },
  'check forge-fhevm-std-parity': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['GENED-01'],
  },
  'check scripts': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['TOPOD-06', 'TOPOD-08', 'TOPOD-09', 'TOPOD-10'],
  },
  'check lockfiles': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['LOCKD-01', 'LOCKD-02'],
  },
  'check makefile-installs': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['TOPOD-04'],
  },
  'check safechain-exclusions': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['LOCKD-04'],
  },
  'check consumer-lockfiles': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['LOCKD-02', 'CONSD-02'],
  },
  'check foundry': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check lint-policy': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check cel': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check json-schemas': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check manifest-coverage': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check published-files': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check vendored-origin': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check tsconfig-paths': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check commit-scope': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check tsc-mode': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check test-ports': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check env-vars': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_CHECK },
  'check md-links': {
    owner: 'core',
    effects: { writes: 'none', network: true, flagOverrides: { '--offline': { network: false } } },
    exitCodes: EXIT_CHECK,
  },
  'check safechain': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_CHECK,
    terms: ['LOCKD-04'],
  },
  'check fhevm-chains-origin': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_CHECK,
    terms: ['LIVED-01'],
  },
  'check fhetest-consistency': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['LIVED-01', 'LIVED-03'],
  },
  'check fhetest-deployments': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_CHECK,
    terms: ['LIVED-01', 'LIVED-03'],
  },
  'check host-contract-versions': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_CHECK,
    terms: ['LIVED-01', 'LIVED-04'],
  },

  // `generate *`
  'generate exports': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'generate chain-constants': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },

  // `sync *`, `bump *`, `update *`
  'sync vendored': {
    owner: 'core',
    effects: {
      writes: 'local',
      network: true,
      flagOverrides: {
        '--check': { writes: 'none' },
        '--digest': { writes: 'none' },
        '--local': { network: false },
      },
    },
    exitCodes: EXIT_ACTION,
    terms: ['VENDD-02', 'VENDD-03', 'VENDD-04'],
  },
  'sync forge-std-doc': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'sync doc-versions': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'sync error-pages': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'sync pinned': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'sync fhevm-chains': { owner: 'core', effects: { writes: 'local', network: true }, exitCodes: EXIT_ACTION },
  'sync hh-v2-constants': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'sync package-json': { owner: 'core', effects: LOCAL_WRITE_WITH_CHECK, exitCodes: EXIT_ACTION },
  'bump vendored': {
    owner: 'core',
    effects: LOCAL_WRITE_NETWORK_WITH_CHECK,
    exitCodes: EXIT_ACTION,
    terms: ['VENDD-03', 'VENDD-04'],
  },
  'update dependencies': {
    owner: 'core',
    effects: { writes: 'local', network: true, flagOverrides: { '--dry-run': { writes: 'none' } } },
    exitCodes: EXIT_ACTION,
  },

  // Forge dependencies
  'install-forge-dependencies': { owner: 'core', effects: { writes: 'local', network: true }, exitCodes: EXIT_ACTION },
  'clean-forge-dependencies': {
    owner: 'core',
    effects: {
      writes: 'local',
      network: false,
      interactive: true,
      flagOverrides: { '--dry-run': { writes: 'none' } },
      notes: 'Prompts for confirmation unless --force is passed.',
    },
    exitCodes: EXIT_ACTION,
  },

  // Listing & inspection
  commands: {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'printed one or more commands',
      1: 'unknown command/rule or zero matches',
      2: 'error',
    },
  },
  'list-consumers': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_ACTION,
    terms: ['CONSD-01', 'LOCKD-02', 'TOPOD-08'],
  },
  'list-forge-std-api': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_ACTION },
  'list-path-fields': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_ACTION },
  'list-lockfiles': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_ACTION,
    terms: ['LOCKD-01', 'LOCKD-02', 'LOCKD-03'],
  },
  'list-packages': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_ACTION,
    terms: ['TOPOD-06', 'TOPOD-08', 'TOPOD-09', 'TOPOD-10', 'TOPOD-11', 'TOPOD-12', 'TOPOD-13'],
  },
  'list-vendored': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_ACTION,
    terms: ['VENDD-02', 'VENDD-03', 'VENDD-04', 'VENDD-05'],
  },
  'path-status': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'editable or outside-manifest',
      1: 'not editable in place (ignored, frozen, vendored, generated, or do-not-edit)',
      2: 'path is outside the workspace root, or error',
    },
  },
  reg: {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'found / printed',
      1: 'ID, section, head, or area does not exist',
      2: 'invalid query or error',
    },
  },
  scaffold: { owner: 'core', effects: { writes: 'local', network: false }, exitCodes: EXIT_ACTION },

  // `version *`
  'version list': {
    owner: 'core',
    effects: { writes: 'none', network: false, flagOverrides: { '--check-npmjs': { network: true } } },
    exitCodes: EXIT_ACTION,
    terms: ['VERSD-01', 'VERSD-02', 'DISTD-04', 'DISTD-10'],
  },
  'version releases': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'releases printed',
      2: 'key has no central version, or git tags cannot be read',
    },
    terms: ['VERSD-01', 'VERSD-04'],
  },
  'version check': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: EXIT_CHECK,
    terms: ['VERSD-01', 'VERSD-02'],
  },
  'version apply': {
    owner: 'core',
    effects: {
      writes: 'local',
      network: false,
      flagOverrides: { '--dry-run': { writes: 'none' }, '--check-npmjs': { network: true } },
    },
    exitCodes: EXIT_ACTION,
    terms: ['VERSD-01', 'VERSD-02'],
  },

  // Distribution, mirror, and publish
  'consumer-test': {
    owner: 'core',
    effects: READ_ONLY_NETWORK,
    exitCodes: EXIT_DECIDABLE_CHECK,
    terms: ['DISTD-06', 'DISTD-16'],
  },
  mirror: {
    owner: 'core',
    effects: {
      writes: 'remote',
      network: true,
      flagOverrides: { '--dry-run': { writes: 'none' } },
      notes:
        "One-way steps: build/verify/test/npm/final-check/status write nothing remotely; preview-push/push/main/draft-release/publish/delete/preview-delete write to GitHub. Two-way 'mirror import <key>' writes locally to this repository only.",
    },
    exitCodes: {
      0: 'step succeeded (or nothing to import)',
      1: 'step failed (or import stopped on conflict / owned value / rewritten destination)',
      2: 'not decided (mirror import) or error',
    },
    terms: ['DISTD-08', 'DISTD-10', 'DISTD-11', 'DISTD-12', 'DISTD-16', 'VERSD-05'],
  },
  'distribution can-publish': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'payload may be published to the destination (and ref, if given)',
      1: 'refused by manifest or release-branch check',
      2: 'manifest cannot be read or error',
    },
    terms: ['DISTD-04', 'DISTD-15', 'GENED-02', 'VERSD-05'],
  },
  'publish order': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_ACTION },
  'publish render': { owner: 'core', effects: READ_ONLY_OFFLINE, exitCodes: EXIT_ACTION },
  'publish pack': { owner: 'core', effects: { writes: 'local', network: false }, exitCodes: EXIT_ACTION },
  'publish check': {
    owner: 'core',
    effects: {
      writes: 'none',
      network: false,
      flagOverrides: { '--check-npmjs': { network: true }, '--audit': { network: true } },
    },
    exitCodes: EXIT_CHECK,
  },
  'publish rehearse': {
    owner: 'core',
    effects: { writes: 'local', network: true },
    exitCodes: EXIT_ACTION,
    terms: ['DISTD-04', 'VERSD-05'],
  },

  // Consumer tests
  'test-consumer': {
    owner: 'core',
    effects: { writes: 'local', network: true },
    exitCodes: EXIT_ACTION,
    terms: ['CONSD-01', 'TOPOD-05', 'TOPOD-08'],
  },
  'test-consumer-regenerate-package-lock': {
    owner: 'core',
    effects: { writes: 'local', network: true },
    exitCodes: EXIT_ACTION,
    terms: ['CONSD-01', 'LOCKD-02'],
  },

  // `test-engine *`
  'test-engine validate': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'inventory valid', 2: 'inventory invalid, usage error, or engine error' },
  },
  'test-engine list': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'selection listed', 2: 'invalid selection or engine error' },
  },
  'test-engine lanes': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'lanes printed', 2: 'invalid selection or engine error' },
  },
  'test-engine shards': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'shards printed', 2: 'invalid selection or engine error' },
  },
  'test-engine run': {
    owner: 'core',
    effects: {
      writes: 'local',
      network: true,
      notes:
        'Runs test commands (live-chain tests use network; local tests are offline) and writes report and per-test logs; --dry-run skips running test commands while still writing the report locally.',
    },
    exitCodes: { 0: 'all selected tests passed', 1: 'one or more tests failed', 2: 'invalid setup or engine error' },
  },
  'test-engine duplicates': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: {
      0: 'no duplicate test cases',
      1: 'duplicate test cases found',
      2: 'invalid selection or engine error',
    },
  },
  'test-engine check-report': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'report valid and complete', 1: 'report invalid or incomplete', 2: 'unreadable report or error' },
  },
  'test-engine ps': {
    owner: 'core',
    effects: READ_ONLY_OFFLINE,
    exitCodes: { 0: 'processes listed', 2: 'engine error' },
  },
  'test-engine kill': {
    owner: 'core',
    effects: {
      writes: 'none',
      network: false,
      notes: 'Writes no files; sends termination signals to matching test-engine node processes.',
    },
    exitCodes: { 0: 'matching nodes stopped', 2: 'invalid arguments or engine error' },
  },
};

export type CommandRuleEntry = {
  readonly ruleId: RuleId;
  readonly requiredOptions?: RequiredOptions | undefined;
};

/** Merge core `COMMAND_METADATA` with metadata declared by plugin CLI commands. */
export function mergePluginCommandMetadata(
  plugins: readonly RepoRulesPlugin[],
): Readonly<Record<string, CommandMetadata>> {
  const merged: Record<string, CommandMetadata> = { ...COMMAND_METADATA };
  for (const { pluginName, tier, commandPath, definition } of collectPluginCommands(plugins)) {
    if (Object.hasOwn(merged, commandPath)) {
      throw new Error(`plugin '${pluginName}' collides with core COMMAND_METADATA key '${commandPath}'`);
    }
    merged[commandPath] = {
      owner: tier === 'repo' ? 'repo-plugin' : 'core',
      ...(tier === 'repo' ? { pluginHandler: pluginName } : {}),
      effects: definition.effects,
      exitCodes: definition.exitCodes,
      ...(definition.terms === undefined || definition.terms.length === 0 ? {} : { terms: definition.terms }),
    };
  }
  return merged;
}

/** The rules enforced by a command path, together with any `REQUIRED_OPTIONS` conditions. */
export function commandRules(
  commandPath: string,
  enforcedRules: Readonly<Record<string, readonly RuleId[]>> = ENFORCED_RULES,
  requiredOptions: Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>> = REQUIRED_OPTIONS,
): readonly CommandRuleEntry[] {
  const ids = enforcedRules[commandPath] ?? [];
  const optionTable = requiredOptions[commandPath];
  return ids.map((ruleId) => ({
    ruleId,
    ...(optionTable?.[ruleId] === undefined ? {} : { requiredOptions: optionTable[ruleId] }),
  }));
}

/** Validates bidirectional coverage and invariants of `metadata` against `commands`. */
export function metadataViolations(
  commands: readonly DocumentedCommand[],
  metadata: Readonly<Record<string, CommandMetadata>> = COMMAND_METADATA,
): readonly string[] {
  const violations: string[] = [];
  const documentedPaths = new Set(commands.map((entry) => entry.path));

  for (const { path, command } of commands) {
    const entry = metadata[path];
    if (entry === undefined) {
      violations.push(`${path}: missing entry in COMMAND_METADATA`);
      continue;
    }

    if (entry.owner === 'repo-plugin' && (entry.pluginHandler === undefined || entry.pluginHandler.trim() === '')) {
      violations.push(`${path}: owner 'repo-plugin' requires a non-empty pluginHandler`);
    }
    if (entry.owner === 'core' && entry.pluginHandler !== undefined) {
      violations.push(`${path}: owner 'core' must not set pluginHandler`);
    }

    const isReadOnlyCheck = path === 'check' || path.startsWith('check ') || READ_ONLY_CHECKS.has(path);
    if (isReadOnlyCheck && entry.effects.writes !== 'none') {
      violations.push(`${path}: check command must declare effects.writes === 'none' (got '${entry.effects.writes}')`);
    }

    for (const flag of Object.keys(entry.effects.flagOverrides ?? {})) {
      const hasOption = command.options.some((opt) => opt.long === flag || opt.short === flag);
      if (!hasOption) {
        violations.push(`${path}: effects.flagOverrides['${flag}'] names no option on this command`);
      }
    }

    const codes = Object.entries(entry.exitCodes);
    if (codes.length === 0 || entry.exitCodes[0] === undefined) {
      violations.push(`${path}: exitCodes must document at least exit code 0`);
    }
    for (const [code, meaning] of codes) {
      if (meaning.trim().length === 0) {
        violations.push(`${path}: exitCodes[${code}] must be non-empty`);
      }
    }
  }

  for (const key of Object.keys(metadata)) {
    if (!documentedPaths.has(key)) {
      violations.push(`COMMAND_METADATA['${key}']: names no documented command`);
    }
  }

  return violations;
}
