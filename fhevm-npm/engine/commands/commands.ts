import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { Command } from 'commander';

import { isEntryId, regLookup } from '../base/reg.ts';
import { buildCliProgram } from '../cli-options.ts';
import {
  type CommandEffects,
  type CommandMetadata,
  type CommandOwner,
  type CommandRuleEntry,
  type DocumentedCommand,
  type ExitCodes,
  GLOBAL_USAGE_EXIT_NOTE,
  TEST_ENGINE_USAGE_EXIT_NOTE,
  collectDocumentedCommands,
  commandRules,
  formatExitCodesHelp,
  formatTermsHelp,
  mergePluginCommandMetadata,
} from '../command-metadata.ts';
import {
  mergePluginEnforcedRules,
  mergePluginRequiredOptions,
  type RequiredOptions,
  type RuleId,
} from '../enforced-rules.ts';
import { getCachedWorkspacePlugins } from '../plugins/config.ts';
import type { RepoRulesPlugin } from '../plugins/contract.ts';
import { TEST_ENGINE_COMMAND, buildTestEngineProgram } from './test-engine.ts';

const RULES_ROOT: readonly string[] = [
  fileURLToPath(new URL('../../../rules', import.meta.url)),
  fileURLToPath(new URL('../../rules', import.meta.url)),
].filter((root) => existsSync(root));
const KINDS_ROOT = fileURLToPath(new URL('../../skills', import.meta.url));

const RULE_ID_PATTERN = /^[A-Z]*R-\d{2,3}[a-z]?$/;
const SUB_RULE_ID_PATTERN = /^([A-Z]*R-\d{2,3}[a-z]?)\.\d+$/;

export type CommandsQuery = {
  readonly path: readonly string[];
  readonly group?: string | undefined;
  readonly owner?: CommandOwner | undefined;
  readonly search?: string | undefined;
  readonly ruleCheck?: string | undefined;
  readonly rule?: boolean | undefined;
  readonly json: boolean;
};

export type CommandArgumentDescriptor = {
  readonly name: string;
  readonly usage: string;
  readonly required: boolean;
  readonly variadic: boolean;
  readonly description: string;
  readonly choices?: readonly string[] | undefined;
};

export type CommandOptionDescriptor = {
  readonly flags: string;
  readonly description: string;
  readonly mandatory: boolean;
  readonly defaultValue?: unknown;
  readonly choices?: readonly string[] | undefined;
};

export type CommandDescriptor = {
  readonly path: string;
  readonly usage: string;
  readonly summary: string;
  readonly description: string;
  readonly owner: CommandOwner;
  readonly pluginHandler?: string | undefined;
  readonly effects: CommandEffects;
  readonly terms?: readonly string[] | undefined;
  readonly rules: readonly CommandRuleEntry[];
  readonly exitCodes: ExitCodes;
  readonly usageExitNote: string;
  readonly arguments: readonly CommandArgumentDescriptor[];
  readonly options: readonly CommandOptionDescriptor[];
};

export type CommandsResult = {
  readonly exitCode: 0 | 1 | 2;
  readonly stdout: string;
  readonly stderr: string;
};

type IndexedCommand = {
  readonly descriptor: CommandDescriptor;
  readonly command: Command;
};

function argUsage(arg: Command['registeredArguments'][number]): string {
  const inner = `${arg.name()}${arg.variadic ? '...' : ''}`;
  return arg.required ? `<${inner}>` : `[${inner}]`;
}

/** Strips machine-dependent filesystem path defaults (e.g. `--root`'s defaultWorkspaceRoot / process.cwd()). */
function deterministicOptionDefault(option: Command['options'][number]): unknown {
  if (option.long === '--root') return undefined;
  return option.defaultValue;
}

function describeCommand(
  entry: DocumentedCommand,
  metadata: Readonly<Record<string, CommandMetadata>>,
  enforcedRules: Readonly<Record<string, readonly RuleId[]>>,
  requiredOptions: Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>>,
): IndexedCommand {
  const { path, command } = entry;
  const meta = metadata[path];
  if (meta === undefined) {
    throw new Error(`commands: missing COMMAND_METADATA entry for '${path}'`);
  }

  const args: CommandArgumentDescriptor[] = command.registeredArguments.map((arg) => ({
    name: arg.name(),
    usage: argUsage(arg),
    required: arg.required,
    variadic: arg.variadic,
    description: arg.description,
    ...(arg.argChoices === undefined ? {} : { choices: [...arg.argChoices] }),
  }));

  const options: CommandOptionDescriptor[] = command.options.map((opt) => {
    const defaultValue = deterministicOptionDefault(opt);
    return {
      flags: opt.flags,
      description: opt.description,
      mandatory: opt.mandatory,
      ...(defaultValue === undefined ? {} : { defaultValue }),
      ...(opt.argChoices === undefined ? {} : { choices: [...opt.argChoices] }),
    };
  });

  const usage =
    path === 'check' ? 'check --rule <id>' : args.length === 0 ? path : `${path} ${args.map((a) => a.usage).join(' ')}`;
  const usageExitNote = path.startsWith(`${TEST_ENGINE_COMMAND} `)
    ? TEST_ENGINE_USAGE_EXIT_NOTE
    : GLOBAL_USAGE_EXIT_NOTE;

  const descriptor: CommandDescriptor = {
    path,
    usage,
    summary: command.summary(),
    description: command.description(),
    owner: meta.owner,
    ...(meta.pluginHandler === undefined ? {} : { pluginHandler: meta.pluginHandler }),
    effects: meta.effects,
    ...(meta.terms === undefined || meta.terms.length === 0 ? {} : { terms: meta.terms }),
    rules: commandRules(path, enforcedRules, requiredOptions),
    exitCodes: meta.exitCodes,
    usageExitNote,
    arguments: args,
    options,
  };

  return { descriptor, command };
}

function buildIndex(plugins: readonly RepoRulesPlugin[] = getCachedWorkspacePlugins()): readonly IndexedCommand[] {
  const metadata = mergePluginCommandMetadata(plugins);
  const enforcedRules = mergePluginEnforcedRules(plugins);
  const requiredOptions = mergePluginRequiredOptions(plugins);
  const documented = [
    ...collectDocumentedCommands(buildCliProgram({}, plugins).program),
    ...collectDocumentedCommands(buildTestEngineProgram(), [TEST_ENGINE_COMMAND]),
  ];
  return documented
    .map((entry) => describeCommand(entry, metadata, enforcedRules, requiredOptions))
    .sort((a, b) => a.descriptor.path.localeCompare(b.descriptor.path));
}

/** All documented CLI command descriptors, sorted by command path, with deterministic fields. */
export function allCommandDescriptors(plugins?: readonly RepoRulesPlugin[]): readonly CommandDescriptor[] {
  return buildIndex(plugins).map((entry) => entry.descriptor);
}

function formatCatalogLine(d: CommandDescriptor): string {
  const parts = [d.owner, `writes:${d.effects.writes}`, `net:${d.effects.network ? 'yes' : 'no'}`];
  if (d.rules.length > 0) {
    parts.push(d.rules.map((r) => r.ruleId).join(','));
  }
  return `${d.usage}  [${parts.join(' | ')}]  ${d.summary}`;
}

function formatRuleEntry(rule: CommandRuleEntry): string {
  if (rule.requiredOptions === undefined) return rule.ruleId;
  const conditions: string[] = [];
  for (const flag of rule.requiredOptions.given) conditions.push(`--${flag}`);
  for (const flag of rule.requiredOptions.absent ?? []) conditions.push(`no --${flag}`);
  return conditions.length === 0 ? rule.ruleId : `${rule.ruleId} (${conditions.join(', ')})`;
}

function formatEffects(effects: CommandEffects): string {
  const parts = [`writes:${effects.writes}`, `network:${effects.network ? 'yes' : 'no'}`];
  if (effects.interactive === true) parts.push('interactive:yes');
  if (effects.flagOverrides !== undefined) {
    const overrides = Object.entries(effects.flagOverrides).map(([flag, over]) => {
      const sub: string[] = [];
      if (over.writes !== undefined) sub.push(`writes:${over.writes}`);
      if (over.network !== undefined) sub.push(`network:${over.network ? 'yes' : 'no'}`);
      return `${flag} -> ${sub.join(', ')}`;
    });
    if (overrides.length > 0) parts.push(`overrides: ${overrides.join('; ')}`);
  }
  return parts.join(' | ');
}

function formatDetail(entry: IndexedCommand): string {
  const { descriptor: d, command } = entry;
  const header: string[] = [
    `Command: ${d.usage}`,
    `Owner: ${d.pluginHandler === undefined ? d.owner : `${d.owner} (handler: ${d.pluginHandler})`}`,
    `Effects: ${formatEffects(d.effects)}`,
  ];
  if (d.effects.notes !== undefined) header.push(`Notes: ${d.effects.notes}`);
  if (d.terms !== undefined && d.terms.length > 0) {
    header.push(formatTermsHelp(d.terms).trim());
  }
  if (d.rules.length > 0) header.push(`Enforces: ${d.rules.map(formatRuleEntry).join(', ')}`);
  const exitBlock = formatExitCodesHelp(d.exitCodes, d.usageExitNote).trimEnd();
  return `${header.join('\n')}\n\n${command.helpInformation().trimEnd()}\n${exitBlock}`;
}

function matchesSearch(d: CommandDescriptor, needle: string): boolean {
  const haystack = [
    d.path,
    d.summary,
    d.description,
    ...d.arguments.flatMap((a) => [a.name, a.description]),
    ...d.options.flatMap((o) => [o.flags, o.description]),
  ]
    .join('\n')
    .toLowerCase();
  return haystack.includes(needle);
}

function matchesGroup(path: string, prefix: string): boolean {
  const normalized = prefix.trim().replace(/\s+/g, ' ');
  return path === normalized || path.startsWith(`${normalized} `);
}

function handleRuleCheck(ruleId: string, index: readonly IndexedCommand[], json: boolean): CommandsResult {
  const parent = SUB_RULE_ID_PATTERN.exec(ruleId)?.[1];
  if (parent !== undefined) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: `commands --rule-check: '${ruleId}' is a sub-rule ID: pass its rule ID, ${parent}`,
    };
  }
  if (!RULE_ID_PATTERN.test(ruleId)) {
    const hint = isEntryId(ruleId) ? `; use 'reg ${ruleId}'` : '';
    return { exitCode: 1, stdout: '', stderr: `commands --rule-check: '${ruleId}' is not a valid rule ID${hint}` };
  }
  const lookup = regLookup({ rulesRoot: RULES_ROOT, kindsRoot: KINDS_ROOT, id: ruleId });
  if (!lookup.found) {
    return { exitCode: 1, stdout: '', stderr: `commands --rule-check: ${lookup.reason}` };
  }
  const frontMatter = lookup.text.split('\n---')[0] ?? '';
  if (/^tag:\s*["']?RETIRED["']?\s*$/m.test(frontMatter)) {
    return { exitCode: 1, stdout: '', stderr: `commands --rule-check: '${ruleId}' is retired` };
  }

  const checkEntry = index.find((e) => e.descriptor.path === 'check');
  const dedicated = index.filter((e) => e.descriptor.rules.some((r) => r.ruleId === ruleId));

  if (json) {
    return {
      exitCode: 0,
      stdout: JSON.stringify(
        {
          rule: ruleId,
          canonical: `check --rule ${ruleId} --root . --json`,
          commands: [
            ...(checkEntry === undefined ? [] : [checkEntry.descriptor]),
            ...dedicated.map((e) => e.descriptor),
          ],
        },
        null,
        2,
      ),
      stderr: '',
    };
  }

  const lines: string[] = [
    `check --rule ${ruleId} --root . --json  [core | canonical rule runner]`,
    ...dedicated.map((e) => {
      const ruleEntry = e.descriptor.rules.find((r) => r.ruleId === ruleId)!;
      return `${formatCatalogLine(e.descriptor)}${
        ruleEntry.requiredOptions === undefined ? '' : `  [requires: ${formatRuleEntry(ruleEntry)}]`
      }`;
    }),
  ];
  return { exitCode: 0, stdout: lines.join('\n'), stderr: '' };
}

/** Pure implementation of `./fhevm-npm-cli commands`: returns exit code, stdout, and stderr. */
export function commandsResult(query: CommandsQuery, plugins?: readonly RepoRulesPlugin[]): CommandsResult {
  if (query.rule === true) {
    if (query.path.length === 1 && query.path[0] === 'check') {
      return commandsResult({ ...query, path: ['check', '--rule'], rule: false }, plugins);
    }
    if (query.path.length === 2 && query.path[0] === 'check') {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `commands: did you mean 'commands --rule-check ${query.path[1]}'?`,
      };
    }
    return {
      exitCode: 1,
      stdout: '',
      stderr:
        'commands: use "commands check --rule" to inspect check --rule, or "commands --rule-check <ID>" to look up a rule.',
    };
  }

  const hasFilters = query.group !== undefined || query.owner !== undefined || query.search !== undefined;
  if (query.ruleCheck !== undefined && (query.path.length > 0 || hasFilters)) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'commands: --rule-check cannot be combined with <path...> or --group/--owner/--search.',
    };
  }
  if (query.path.length > 0 && hasFilters) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: 'commands: <path...> cannot be combined with --group, --owner, or --search.',
    };
  }

  const index = buildIndex(plugins);

  if (query.ruleCheck !== undefined) {
    return handleRuleCheck(query.ruleCheck, index, query.json);
  }

  // Targeted lookup: `commands <path...>`
  if (query.path.length > 0) {
    const rawTarget = query.path.join(' ').trim().replace(/\s+/g, ' ');
    const target = rawTarget === 'check --rule' ? 'check' : rawTarget;
    const exact = index.find((e) => e.descriptor.path === target);
    const children = index.filter((e) => e.descriptor.path.startsWith(`${target} `));

    if (exact === undefined && children.length === 0) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `commands: unknown command or group '${rawTarget}'. Run 'commands' to list all commands.`,
      };
    }

    if (query.json) {
      if (exact !== undefined && children.length === 0) {
        return { exitCode: 0, stdout: JSON.stringify(exact.descriptor, null, 2), stderr: '' };
      }
      const payload =
        exact !== undefined
          ? { command: exact.descriptor, subcommands: children.map((c) => c.descriptor) }
          : children.map((c) => c.descriptor);
      return { exitCode: 0, stdout: JSON.stringify(payload, null, 2), stderr: '' };
    }

    if (exact !== undefined && children.length === 0) {
      return { exitCode: 0, stdout: formatDetail(exact), stderr: '' };
    }
    if (exact !== undefined && children.length > 0) {
      const subLines = children.map((c) => formatCatalogLine(c.descriptor)).join('\n');
      return {
        exitCode: 0,
        stdout: `${formatDetail(exact)}\n\nSubcommands (${children.length}):\n${subLines}`,
        stderr: '',
      };
    }
    return { exitCode: 0, stdout: children.map((c) => formatCatalogLine(c.descriptor)).join('\n'), stderr: '' };
  }

  // Catalog mode with optional filters
  let filtered = index;
  if (query.group !== undefined) {
    filtered = filtered.filter((e) => matchesGroup(e.descriptor.path, query.group!));
  }
  if (query.owner !== undefined) {
    filtered = filtered.filter((e) => e.descriptor.owner === query.owner);
  }
  if (query.search !== undefined) {
    const needle = query.search.toLowerCase();
    filtered = filtered.filter((e) => matchesSearch(e.descriptor, needle));
  }

  if (filtered.length === 0) {
    return { exitCode: 1, stdout: '', stderr: 'commands: no commands matched the given filter(s).' };
  }

  if (query.json) {
    return {
      exitCode: 0,
      stdout: JSON.stringify(
        filtered.map((e) => e.descriptor),
        null,
        2,
      ),
      stderr: '',
    };
  }

  return { exitCode: 0, stdout: filtered.map((e) => formatCatalogLine(e.descriptor)).join('\n'), stderr: '' };
}

export function commandsCommand(query: CommandsQuery, plugins?: readonly RepoRulesPlugin[]): 0 | 1 | 2 {
  const result = commandsResult(query, plugins);
  if (result.stdout.length > 0) console.log(result.stdout);
  if (result.stderr.length > 0) console.error(result.stderr);
  return result.exitCode;
}
