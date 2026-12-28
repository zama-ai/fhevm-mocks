import type { RegCommandInput } from './commands/reg.ts';
import { ISSUE_SEVERITIES, type IssueSeverity } from './base/reg.ts';
import { Argument, Command, InvalidArgumentError, Option } from 'commander';
import { PUBLISH_DESTINATIONS, type PublishDestination } from './base/distribution-guard.ts';
import { MIRROR_STEPS, type MirrorOptions, type MirrorStep } from './base/mirror.ts';
import { BANNER_LINES, HEAD_BYTES } from './base/checks/generated.ts';
import { CONTAINED_KINDS, type ContainedKind } from './base/path-status.ts';
import { resolve } from 'node:path';

import { defaultWorkspaceRoot } from './base/paths.ts';
import { jsonBooksPhrase } from './base/json-rule-books.ts';
import {
  ENFORCED_RULES,
  REQUIRED_OPTIONS,
  type RequiredOptions,
  type RuleId,
  mergePluginEnforcedRules,
  mergePluginRequiredOptions,
} from './enforced-rules.ts';
import type { CommandsQuery } from './commands/commands.ts';
import type { CommandOwner } from './command-metadata.ts';
import { GLOSSARY_HINT, attachExitCodesHelp, mergePluginCommandMetadata } from './command-metadata.ts';
import { getCachedWorkspacePlugins } from './plugins/config.ts';
import { type PluginCliCommandDefinition, type RepoRulesPlugin, collectPluginCommands } from './plugins/contract.ts';
import { type AuditLevel, auditLevels, isAuditLevel } from './base/publish-audit.ts';
import { type Verbosity, increaseVerbosity } from './base/verbosity.ts';

export const commandNames = [
  'names',
  'dependencies',
  'pinned-dependencies',
  'package-json',
  'package-json-paths',
  'workspaces',
  'scripts',
  'lockfiles',
  'consumer-lockfiles',
  'manifest-coverage',
  'published-files',
  'foundry',
  'json-schemas',
  'cel',
  'lint-policy',
  'tsconfig-paths',
  'tsc-mode',
  'test-ports',
  'env-vars',
  'commit-scope',
  'generations',
  'generation-parity',
  'forge-fhevm-std-parity',
  'extraneous',
  'installed-optionals',
  'makefile-installs',
  'safechain-exclusions',
  'forge-std-chains',
  'docs',
] as const;
export type CommandName = (typeof commandNames)[number];

export type CliOptions = {
  readonly command:
    | CommandName
    | 'check-fhevm-chains-origin'
    | 'check-fhetest-deployments'
    | 'check-host-contract-versions'
    | 'check-fhetest-consistency'
    | 'check-md-links'
    | 'check-safechain'
    | 'check-vendored-origin'
    | 'clean-forge-dependencies'
    | 'generate-chain-constants'
    | 'generate-exports'
    | 'plugin-command'
    | 'install-forge-dependencies'
    | 'list-consumers'
    | 'list-forge-std-api'
    | 'list-lockfiles'
    | 'list-packages'
    | 'list-path-fields'
    | 'list-vendored'
    | 'commands'
    | 'path-status'
    | 'reg'
    | 'check-rule'
    | 'scaffold'
    | 'version-apply'
    | 'version-check'
    | 'version-list'
    | 'version-releases'
    | 'publish-check'
    | 'distribution-can-publish'
    | 'check-distribution-guards'
    | 'check-distribution-npm-equals-git'
    | 'check-distribution-destination'
    | 'check-distribution-git-sync'
    | 'mirror-import'
    | 'consumer-test'
    | 'mirror'
    | 'publish-rehearse'
    | 'publish-order'
    | 'publish-pack'
    | 'publish-render'
    | 'sync-fhevm-chains'
    | 'sync-hh-v2-constants' // hh-v2-constants
    | 'sync-vendored'
    | 'sync-forge-std-doc'
    | 'sync-doc-versions'
    | 'sync-error-pages'
    | 'sync-package-json'
    | 'sync-pinned'
    | 'bump-vendored'
    | 'test-consumer'
    | 'test-consumer-regenerate-package-lock'
    | 'update-dependencies';
  readonly workspaceRoot: string;
  readonly manifestFile: string;
  readonly verbosity: Verbosity;
  readonly sortPackageJson: boolean;
} & (
  | { readonly command: CommandName }
  | { readonly command: 'check-vendored-origin'; readonly packageSelector?: string }
  | { readonly command: 'generate-chain-constants'; readonly check: boolean }
  | { readonly command: 'generate-exports'; readonly exportManifestFile: string; readonly check: boolean }
  | {
      readonly command: 'plugin-command';
      readonly pluginName: string;
      readonly pluginCommand: PluginCliCommandDefinition;
      readonly args: readonly (string | readonly string[] | undefined)[];
      readonly options: Readonly<Record<string, unknown>>;
      readonly check: boolean;
    }
  | { readonly command: 'install-forge-dependencies'; readonly packageSelector?: string }
  | {
      readonly command: 'clean-forge-dependencies';
      readonly packageSelector?: string;
      readonly dryRun: boolean;
      readonly force: boolean;
    }
  | { readonly command: 'list-consumers' }
  | { readonly command: 'list-forge-std-api' }
  | { readonly command: 'list-path-fields' }
  | {
      readonly command: 'list-lockfiles';
      /** A lockfile: list its LOCKD-03 downloaded nodes instead of the lockfiles. */
      readonly downloaded?: string | undefined;
    }
  | {
      readonly command: 'list-packages';
      readonly discovered: boolean;
    }
  | {
      readonly command: 'list-vendored';
      readonly pinned: boolean;
      readonly local: boolean;
      readonly pins: boolean;
      readonly reasons: boolean;
    }
  | {
      readonly command: 'path-status';
      readonly path: string;
      /** The kinds of `contains` items to list; undefined lists none, only their counts (or all with -v). */
      readonly show: readonly ContainedKind[] | undefined;
      /** Print one JSON object instead of the lines. */
      readonly json: boolean;
    }
  | {
      readonly command: 'commands';
      readonly query: CommandsQuery;
    }
  | {
      readonly command: 'reg';
      readonly query: RegCommandInput;
    }
  | {
      readonly command: 'check-rule';
      readonly ruleId: string;
      /** VERSR-03 only: pack each npm-published package and judge its tarball. */
      readonly pack: boolean;
      /** DEPLR-04 only: base git ref for frozen-record comparison. */
      readonly base?: string | undefined;
      /** Print one CheckResult as JSON instead of lines; topology rules only, for now. */
      readonly json: boolean;
    }
  | {
      readonly command: 'scaffold';
      readonly selector: string;
      readonly out: string;
      readonly registry?: string;
      readonly force: boolean;
    }
  | {
      readonly command: 'publish-check';
      readonly payload: string;
      readonly outDir?: string;
      readonly checkNpmjs: boolean;
      readonly retries: number;
      readonly retryDelaySeconds: number;
      readonly auditLevel?: AuditLevel;
    }
  | { readonly command: 'publish-order' }
  | { readonly command: 'check-distribution-guards' }
  | { readonly command: 'check-distribution-npm-equals-git'; readonly key?: string }
  | {
      readonly command: 'check-distribution-destination';
      readonly destination: 'exists' | 'npm' | 'soldeer' | 'git';
      readonly key?: string;
      readonly release?: string;
      /** npm only: the tarball the release's build packed, used as its render (DISTD-06). */
      readonly render?: string;
    }
  | ({ readonly command: 'mirror' } & MirrorRequest)
  | { readonly command: 'check-distribution-git-sync'; readonly key?: string }
  | { readonly command: 'mirror-import'; readonly key: string; readonly dryRun: boolean }
  | {
      readonly command: 'consumer-test';
      readonly key: string;
      readonly from: string;
      readonly commit: string;
      readonly backfill?: string;
      readonly keep: boolean;
    }
  | {
      readonly command: 'distribution-can-publish';
      readonly key: string;
      readonly to: PublishDestination;
      readonly ref?: string;
    }
  | {
      readonly command: 'publish-rehearse';
      readonly auditLevel: AuditLevel;
      readonly outDir?: string;
    }
  | { readonly command: 'publish-pack'; readonly payload: string; readonly outDir?: string }
  | { readonly command: 'publish-render'; readonly payload: string; readonly json: boolean }
  | {
      readonly command: 'version-apply';
      readonly dryRun: boolean;
      readonly checkNpmjs: boolean;
      readonly allowDowngrade: boolean;
    }
  | { readonly command: 'version-check' }
  | {
      readonly command: 'version-list';
      readonly checkNpmjs: boolean;
      readonly json: boolean;
      readonly places: boolean;
    }
  | { readonly command: 'version-releases'; readonly key: string; readonly json: boolean }
  | { readonly command: 'check-fhevm-chains-origin' }
  | { readonly command: 'check-fhetest-consistency' }
  | {
      readonly command: 'check-fhetest-deployments';
      readonly chain?: string;
    }
  | {
      readonly command: 'check-host-contract-versions';
      readonly chain?: string;
    }
  | { readonly command: 'check-md-links'; readonly offline: boolean }
  | { readonly command: 'check-safechain'; readonly minAgeHours: number }
  | { readonly command: 'update-dependencies'; readonly minAgeHours: number; readonly dryRun: boolean }
  | { readonly command: 'sync-fhevm-chains'; readonly commit?: string; readonly latest: boolean }
  | { readonly command: 'sync-hh-v2-constants'; readonly check: boolean } // hh-v2-constants
  | {
      readonly command: 'sync-vendored';
      readonly check: boolean;
      readonly digest: boolean;
      readonly ci: boolean;
      readonly local: boolean;
    }
  | { readonly command: 'sync-forge-std-doc'; readonly check: boolean; readonly accept: readonly string[] }
  | { readonly command: 'sync-doc-versions'; readonly check: boolean }
  | { readonly command: 'sync-error-pages'; readonly check: boolean }
  | { readonly command: 'sync-package-json'; readonly check: boolean }
  | { readonly command: 'sync-pinned'; readonly check: boolean }
  | {
      readonly command: 'bump-vendored';
      readonly selector: string;
      readonly repository?: string;
      readonly tag?: string;
      readonly commit?: string;
      readonly check: boolean;
    }
  | {
      readonly command: 'test-consumer-regenerate-package-lock';
      readonly packageSelector?: string;
      readonly fresh: boolean;
    }
  | {
      readonly command: 'test-consumer';
      readonly packageSelector?: string;
      readonly all: boolean;
      readonly output?: string;
      readonly testFile?: string;
      readonly force: boolean;
      readonly buildLinkedDependencies: boolean;
      readonly run: boolean;
      readonly ci: boolean;
    }
);

type RawOptions = {
  readonly root: string;
  readonly verbose: Verbosity;
};

type RawTestConsumerOptions = {
  readonly all: boolean;
  readonly output?: string;
  readonly testFile?: string;
  readonly force: boolean;
  readonly buildLinkedDependencies: boolean;
  readonly run: boolean;
  readonly ci: boolean;
};

/** What `<command> --rule-id <ID>` answers: whether the command enforces that rule. */
/** `mirror <step> <key> (<tag> | --all)`: one step of the mirroring engine (MODEL 10). */
export type MirrorRequest = {
  readonly step: MirrorStep;
  readonly key: string;
  readonly tag?: string;
  readonly all: boolean;
  readonly options: MirrorOptions;
};

export type RuleIdAnswer = { readonly command: 'rule-id'; readonly enforced: boolean };

/** Thrown from inside commander's option event, to stop parsing once `--rule-id` is answered. */
class RuleIdAnswered extends Error {
  readonly answer: RuleIdAnswer;

  constructor(answer: RuleIdAnswer) {
    super('rule-id answered');
    this.answer = answer;
  }
}

/** The parsed options of a run, with the path of the command that runs, as `check names`. */
export type ParsedRun = CliOptions & { readonly commandPath: string };

/** Parses the command line, or answers `--rule-id` without parsing the rest. */
export function parseCli(
  argv: readonly string[],
  plugins: readonly RepoRulesPlugin[] = getCachedWorkspacePlugins(),
): ParsedRun | RuleIdAnswer {
  const ran: { commandPath?: string } = {};
  try {
    const options = parseCliOptions(argv, ran, plugins);
    return { ...options, commandPath: ran.commandPath ?? '' };
  } catch (error) {
    if (error instanceof RuleIdAnswered) return error.answer;
    throw error;
  }
}

/**
 * Gives every leaf command `--rule-id <ID>`, which answers from `table` and runs nothing. Commander first
 * reads the whole line as it would without the option, so an unknown option or an extra argument still
 * fails; only a missing required argument or mandatory option is excused, because the question does not
 * need them. The answer is then thrown from the command's preAction hook, before its action runs. A rule
 * listed in REQUIRED_OPTIONS is answered yes only when those options are given.
 *
 * Throws when a key of `table` names no leaf command, since that command would answer no to every
 * rule without anyone noticing. Turns off the implicit `help` command, which would otherwise print help
 * and exit 0 for any `--rule-id`; `--help` still works.
 */
export function addRuleIdOption(
  group: Command,
  table: Readonly<Record<string, readonly RuleId[]>>,
  onRun: (commandPath: string) => void = () => {},
  requiredOptions: Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>> = REQUIRED_OPTIONS,
): void {
  const leaves = new Set<string>();
  addRuleIdOptionBelow(group, table, [], leaves, onRun, requiredOptions);
  const unknown = Object.keys(table).filter((key) => !leaves.has(key));
  if (unknown.length > 0) {
    throw new Error(`ENFORCED_RULES names ${unknown.map((key) => `'${key}'`).join(', ')}, which is no command`);
  }
}

function addRuleIdOptionBelow(
  group: Command,
  table: Readonly<Record<string, readonly RuleId[]>>,
  path: readonly string[],
  leaves: Set<string>,
  onRun: (commandPath: string) => void,
  requiredOptions: Readonly<Record<string, Readonly<Partial<Record<RuleId, RequiredOptions>>>>>,
): void {
  group.helpCommand(false);
  for (const command of group.commands) {
    const commandPath = [...path, command.name()];
    if (command.commands.length > 0) {
      addRuleIdOptionBelow(command, table, commandPath, leaves, onRun, requiredOptions);
      continue;
    }
    const key = commandPath.join(' ');
    leaves.add(key);
    const ids = table[key] ?? [];
    command.addOption(
      new Option('--rule-id <id>', 'exit 0 if this command enforces the rule <id>, 1 if not; runs nothing'),
    );
    if (ids.length > 0) command.addHelpText('after', `\nEnforces the rules: ${ids.join(', ')}\n`);
    command.on('option:rule-id', () => {
      for (const argument of command.registeredArguments) argument.required = false;
      for (const option of command.options) option.mandatory = false;
    });
    command.hook('preAction', () => {
      const id = command.opts<{ readonly ruleId?: string }>().ruleId;
      if (id === undefined) {
        onRun(key);
        return;
      }
      const given = command.opts<Record<string, unknown>>();
      const needed = requiredOptions[key]?.[id as RuleId];
      const isSet = (option: string): boolean => ![undefined, false, ''].includes(given[option] as never);
      const enforced =
        ids.includes(id as RuleId) && (needed?.given ?? []).every(isSet) && !(needed?.absent ?? []).some(isSet);
      throw new RuleIdAnswered({ command: 'rule-id', enforced });
    });
  }
}

function parseContainedKinds(value: string): readonly ContainedKind[] {
  const kinds = value.split(',').map((kind) => kind.trim());
  const unknown = kinds.filter((kind) => !(CONTAINED_KINDS as readonly string[]).includes(kind));
  if (unknown.length > 0) {
    throw new InvalidArgumentError(`unknown kind ${unknown.join(', ')}: use ${CONTAINED_KINDS.join(', ')}`);
  }
  return kinds as ContainedKind[];
}

export type BuiltCliProgram = {
  readonly program: Command;
  readonly result: () => CliOptions;
};

/**
 * Builds the `fhevm-npm` Commander tree (with `--rule-id` hooks applied) without parsing argv.
 * Each built program is single-use for parsing: call `program.parse([...argv], { from: 'user' })` once and then
 * `result()` to obtain `CliOptions`.
 */
export function buildCliProgram(
  ran: { commandPath?: string } = {},
  plugins: readonly RepoRulesPlugin[] = getCachedWorkspacePlugins(),
): BuiltCliProgram {
  const program = new Command()
    .name('fhevm-npm')
    .description('Validate the npm workspace policy from npm-manifest.json.')
    .showHelpAfterError()
    .showSuggestionAfterError()
    .addOption(new Option('-r, --root <path>', 'sdk workspace root').default(defaultWorkspaceRoot))
    .option(
      '-v, --verbose',
      'increase verbosity; repeat up to -vvvv (-vv preserves the previous verbose behavior)',
      increaseVerbosity,
      0,
    )
    .addHelpText('after', GLOSSARY_HINT);

  let selected: CommandName | undefined;
  let pluginCommandSelection:
    | {
        readonly pluginName: string;
        readonly pluginCommand: PluginCliCommandDefinition;
        readonly args: readonly (string | readonly string[] | undefined)[];
        readonly options: Readonly<Record<string, unknown>>;
        readonly check: boolean;
      }
    | undefined;
  let generateExports: { readonly exportManifestFile: string; readonly check: boolean } | undefined;
  let generateChainConstants: { readonly check: boolean } | undefined;
  let sortPackageJson = false;
  let vendoredPackageSelector: string | undefined;
  let checkAllVendored = false;
  let forgeDependencyPackageSelector: string | undefined;
  let installAllForgeDependencies = false;
  let cleanForgeDependencies:
    { readonly packageSelector?: string; readonly dryRun: boolean; readonly force: boolean } | undefined;
  let listConsumersSelected = false;
  let listForgeStdApiSelected = false;
  let listPathFieldsSelected = false;
  let listPackagesSelected = false;
  let listLockfilesSelected: { readonly downloaded?: string | undefined } | undefined;
  let listDiscoveredPackages = false;
  let listVendored:
    | { readonly pinned: boolean; readonly local: boolean; readonly pins: boolean; readonly reasons: boolean }
    | undefined;
  let pathStatusPath: string | undefined;
  let pathStatusShow: readonly ContainedKind[] | undefined;
  let pathStatusJson = false;
  let regQuery: RegCommandInput | undefined;
  let commandsQuery: CommandsQuery | undefined;
  let checkRuleId: string | undefined;
  let checkRulePack = false;
  let checkRuleBase: string | undefined;
  let checkRuleJson = false;
  let scaffoldOptions:
    | { readonly selector: string; readonly out: string; readonly registry?: string; readonly force: boolean }
    | undefined;
  let listVersions: { readonly checkNpmjs: boolean; readonly json: boolean; readonly places: boolean } | undefined;
  let versionReleases: { readonly key: string; readonly json: boolean } | undefined;
  let versionCheckSelected = false;
  let versionApply:
    { readonly dryRun: boolean; readonly checkNpmjs: boolean; readonly allowDowngrade: boolean } | undefined;
  let publishOrderSelected = false;
  let publishRender: { readonly payload: string; readonly json: boolean } | undefined;
  let publishPack: { readonly payload: string; readonly outDir?: string } | undefined;
  let distributionGuardsSelected = false;
  let npmEqualsGitRequest: { readonly key?: string } | undefined;
  let destinationRequest:
    | {
        readonly destination: 'exists' | 'npm' | 'soldeer' | 'git';
        readonly key?: string;
        readonly release?: string;
        readonly render?: string;
      }
    | undefined;
  let mirrorRequest: MirrorRequest | undefined;
  let gitSyncRequest: { readonly key?: string } | undefined;
  let importRequest: { readonly key: string; readonly dryRun: boolean } | undefined;
  let consumerTestRequest:
    | {
        readonly key: string;
        readonly from: string;
        readonly commit: string;
        readonly backfill?: string;
        readonly keep: boolean;
      }
    | undefined;
  let canPublishRequest: { readonly key: string; readonly to: PublishDestination; readonly ref?: string } | undefined;
  let publishRehearse: { readonly auditLevel: AuditLevel; readonly outDir?: string } | undefined;
  let publishCheck:
    | {
        readonly payload: string;
        readonly outDir?: string;
        readonly checkNpmjs: boolean;
        readonly retries: number;
        readonly retryDelaySeconds: number;
        readonly auditLevel?: AuditLevel;
      }
    | undefined;
  let syncVendored:
    { readonly check: boolean; readonly digest: boolean; readonly ci: boolean; readonly local: boolean } | undefined;
  let syncForgeStdDoc: { readonly check: boolean; readonly accept: readonly string[] } | undefined;
  let syncDocVersions: { readonly check: boolean } | undefined;
  let syncErrorPages: { readonly check: boolean } | undefined;
  let syncPackageJson: { readonly check: boolean } | undefined;
  let syncPinned: { readonly check: boolean } | undefined;
  let bumpVendored:
    | {
        readonly selector: string;
        readonly repository?: string;
        readonly tag?: string;
        readonly commit?: string;
        readonly check: boolean;
      }
    | undefined;
  let syncFhevmChains: { readonly commit?: string; readonly latest: boolean } | undefined;
  let checkFhevmChainsOrigin = false;
  let checkFhetestConsistency = false;
  let checkFhetestDeployments: { readonly chain?: string } | undefined;
  let checkHostContractVersions: { readonly chain?: string } | undefined;
  let checkMdLinks: { readonly offline: boolean } | undefined;
  let checkSafechain: { readonly minAgeHours: number } | undefined;
  let updateDependencies: { readonly minAgeHours: number; readonly dryRun: boolean } | undefined;
  let syncHhV2Constants: { readonly check: boolean } | undefined; // hh-v2-constants
  let regenerateConsumerPackageLocks = false;
  let regenerateConsumerPackageLocksFresh = false;
  let regenerateConsumerPackageLockSelector: string | undefined;
  let testConsumer:
    | {
        readonly packageSelector?: string;
        readonly all: boolean;
        readonly output?: string;
        readonly testFile?: string;
        readonly force: boolean;
        readonly buildLinkedDependencies: boolean;
        readonly run: boolean;
        readonly ci: boolean;
      }
    | undefined;
  // The validation group: every read-only policy check, one level down so `fhevm-npm check` lists them
  // instead of the top level carrying nineteen check-* siblings.
  const check = program
    .command('check')
    .summary('Check one rule by ID (--rule), or run a check subcommand.')
    .description('Check the workspace against the project rules. Only reads files, never changes them.')
    .option(
      '--rule <id>',
      'print the findings of one rule of any book, such as TOPOR-05 or R-01, each under its sub-rule ID',
    )
    .option(
      '--pack',
      'with --rule VERSR-03: pack each npm-published package into a temp folder and judge its tarball; no registry access',
    )
    .option('--base-ref <ref>', 'with --rule DEPLR-04: git base ref for frozen-record comparison')
    .option(
      '--json',
      'with --rule: print one JSON object (rule, result, items with an action each) instead of lines; ' +
        `${jsonBooksPhrase()} rules only for now, any other rule replies one "stop" item`,
    )
    .action(
      (options: {
        readonly rule?: string;
        readonly pack?: boolean;
        readonly baseRef?: string;
        readonly json?: boolean;
      }) => {
        if (options.rule === undefined) check.help({ error: true });

        checkRuleId = options.rule;
        checkRulePack = options.pack === true;
        checkRuleBase = options.baseRef;
        checkRuleJson = options.json === true;
      },
    );
  check
    .command('names')
    .summary('Check package names, -dev suffixes, and private flags.')
    .description('Check every package name, its -dev suffix and its private flag.')
    .action(() => {
      selected = 'names';
    });
  check
    .command('dependencies')
    .summary('Check that packages declare all dependencies they use.')
    .description('Check that each package declares the dependencies it actually uses.')
    .action(() => {
      selected = 'dependencies';
    });
  check
    .command('pinned-dependencies')
    .summary('Check that shared dependencies match manifest pins.')
    .description('Check that shared dependencies all use the one version pinned in the manifest.')
    .action(() => {
      selected = 'pinned-dependencies';
    });
  check
    .command('package-json')
    .summary('Check package.json required fields, ordering, and formatting.')
    .description('Check package.json required fields, ordering and formatting.')
    .action(() => {
      selected = 'package-json';
    });
  check
    .command('package-json-paths')
    .summary('Check that entry-point paths in package.json exist on disk.')
    .description('Check that paths written in package.json really exist. Build the packages first.')
    .addHelpText(
      'after',
      `
Prerequisite:
  Build the project first because package.json entry points may reference generated files.
`,
    )
    .action(() => {
      selected = 'package-json-paths';
    });
  check
    .command('workspaces')
    .summary('Check workspace member lists and unique package names.')
    .description('Check the workspace member list, and that no two packages claim the same name.')
    .action(() => {
      selected = 'workspaces';
    });
  check
    .command('generations')
    .summary('Check that packages depend on the current generation.')
    .description('Check that packages depend on the current generation, not an older one.')
    .action(() => {
      selected = 'generations';
    });
  check
    .command('extraneous')
    .summary('Check that no package-lock.json holds an extraneous node.')
    .description('Check that no package-lock.json carries an extraneous node.')
    .action(() => {
      selected = 'extraneous';
    });
  check
    .command('installed-optionals')
    .summary('Check that platform optional packages from lockfiles are installed.')
    .description('Check that every optional package the lockfile gives this platform is installed.')
    .action(() => {
      selected = 'installed-optionals';
    });
  check
    .command('docs')
    .summary('Check docs folder placement, skills/, and tool isolation.')
    .description('Check that each docs folder sits next to a published pkg/, holds skills/, and that no tool reads it.')
    .action(() => {
      selected = 'docs';
    });
  check
    .command('forge-std-chains')
    .summary('Check that StdFhevmChains.sol matches fhevm-chains.config.json.')
    .description("Check that forge-fhevm-std's StdFhevmChains.sol carries the addresses of fhevm-chains.config.json.")
    .action(() => {
      selected = 'forge-std-chains';
    });
  const checkDistribution = check.command('distribution').description('Check where the payloads go (DISTD-01).');
  checkDistribution
    .command('guards')
    .summary('Check that publish workflow jobs depend on credential-free guards.')
    .description(
      'Check that every workflow job that writes to npmjs.com needs a job of its own, with no credential, that runs ' +
        'distribution can-publish --to npm --ref on the payload its job chain packs, and that no workflow that ' +
        'publishes writes the release branch as a literal (DISTR-06).',
    )
    .action(() => {
      distributionGuardsSelected = true;
    });
  checkDistribution
    .command('npm-equals-git')
    .summary('Check that publish pack output equals tracked Git files.')
    .description(
      'Check that the tarball publish pack makes for an npm-published entry with a tree Git copy or a Soldeer copy ' +
        'holds exactly its tracked files at HEAD, path by path and byte by byte (DISTR-07). With no key, every such ' +
        'entry. Example: check distribution npm-equals-git ./path/to/pkg.',
    )
    .argument(
      '[key]',
      "npm-manifest.json#packages key ('./...', leading './' optional) of an npm-published entry with tree Git or Soldeer (from 'version list')",
    )
    .action((key: string | undefined) => {
      npmEqualsGitRequest = key === undefined ? {} : { key };
    });
  checkDistribution
    .command('exists')
    .summary('Check over the network that declared destinations exist.')
    .description(
      'Read every destination of each distribution entry over the network, read-only and without credentials, and ' +
        'check that it exists: the GitHub repository, the npm name, the Soldeer project (DISTR-08). With no key, every ' +
        'entry. Example: check distribution exists ./path/to/pkg.',
    )
    .argument(
      '[key]',
      "npm-manifest.json#packages key ('./...', leading './' optional) of a distribution entry (from 'version list')",
    )
    .action((key: string | undefined) => {
      destinationRequest = { destination: 'exists', ...(key === undefined ? {} : { key }) };
    });
  checkDistribution
    .command('git-sync')
    .summary('Check two-way Git destination sync state and base invariant.')
    .description(
      'Read the two-way Git destination of each entry over the network, read-only and without credentials, print its ' +
        'state (no base, rewritten, in sync, ahead, behind, diverged), and check the base invariant at ' +
        'git.sync.baseSource, that the render of the import of theirs is theirs, and the destination-only files ' +
        '(DISTR-12). An owned value theirs changed since base is reported. With no key, every two-way entry. Example: ' +
        'check distribution git-sync ./path/to/pkg.',
    )
    .argument(
      '[key]',
      "npm-manifest.json#packages key ('./...', leading './' optional) whose git.sync.mode is 'two-way' (listed with 'version list'; see 'reg DISTD-11')",
    )
    .action((key: string | undefined) => {
      gitSyncRequest = key === undefined ? {} : { key };
    });
  const releasedDestinations = {
    npm: {
      summary: 'Check published npm releases from npm.since against renders.',
      what: 'npmjs.com serves each release from npm.since, its tarball matches its integrity and holds the files of its render (DISTR-09)',
    },
    soldeer: {
      summary: 'Check published Soldeer releases from soldeer.since against renders.',
      what:
        'soldeer.xyz serves each release from soldeer.since and no prerelease, each zip holds the files of its render, ' +
        'and npmjs.com serves each release Soldeer serves (DISTR-10)',
    },
    git: {
      summary: 'Check one-way Git mirror releases and refs against renders.',
      what:
        'the GitHub repository holds the tag of each release from git.history.since on its layout, with the files of its ' +
        'render, main at the highest release under lines, and only mirror commits on the refs the mirror owns (DISTR-11)',
    },
  } as const;
  for (const [destination, info] of Object.entries(releasedDestinations) as [
    'npm' | 'soldeer' | 'git',
    { readonly summary: string; readonly what: string },
  ][]) {
    checkDistribution
      .command(destination)
      .summary(info.summary)
      .description(
        `Check, over the network and read-only, that ${info.what}. The releases: those of this branch's line from since ` +
          '(--all), or one (--release). With no key, every entry with the destination. Example: check distribution ' +
          `${destination} ./path/to/pkg --release 0.14.2.`,
      )
      .argument(
        '[key]',
        `npm-manifest.json#packages key ('./...', leading './' optional) of an entry with a ${destination} destination (from 'version list')`,
      )
      .option('--all', 'every release of this branch line from since')
      .option('--release <X.Y.Z>', 'one release of this branch line from since')
      .option(
        '--render <tarball>',
        'npm only, with a key and --release: the tarball the release build packed, as its render; the version need ' +
          'not be tagged yet (the release workflow, after publish)',
      )
      .action(
        (
          key: string | undefined,
          options: { readonly all?: boolean; readonly release?: string; readonly render?: string },
        ) => {
          if ((options.all === true) === (options.release !== undefined)) {
            throw new Error(`check distribution ${destination}: pass exactly one of --all and --release X.Y.Z`);
          }
          if (
            options.render !== undefined &&
            (destination !== 'npm' || key === undefined || options.release === undefined)
          ) {
            throw new Error('--render goes only with check distribution npm <key> --release X.Y.Z');
          }
          destinationRequest = {
            destination,
            ...(key === undefined ? {} : { key }),
            ...(options.release === undefined ? {} : { release: options.release }),
            ...(options.render === undefined ? {} : { render: resolve(options.render) }),
          };
        },
      );
  }
  check
    .command('generation-parity')
    .summary('Check that the previous generation matches its release branch.')
    .description('Check that the previous generation is byte-identical to its own release branch.')
    .action(() => {
      selected = 'generation-parity';
    });
  check
    .command('forge-fhevm-std-parity')
    .summary('Check that forge-fhevm-std payload matches across generations.')
    .description("Check that forge-fhevm-std's published package is identical across generations.")
    .action(() => {
      selected = 'forge-fhevm-std-parity';
    });
  check
    .command('scripts')
    .summary('Check that every package defines its required npm scripts.')
    .description('Check that every package defines the standard scripts it is expected to have.')
    .addHelpText(
      'after',
      `
Checked scripts:
  compile        Required on every dev owner of a published package.
  build          Optional everyday sweep; when present it must reach fmt:check, lint and compile.
  clean          Required on every dev owner of a published package.
  forge:fmt      Required on every package owning Solidity; published payloads use their dev owner.
  forge:fmt:check Required on every package owning Solidity; published payloads use their dev owner.
  forge:lint     Required on every package owning Solidity; published payloads use their dev owner.
  lint           Required on every dev package, shared helper and internal consumer.
  pack:tarball   Required on every dev owner of an npm-distributed package.
  eslint.config.js The only package-level ESLint config filename; required beside every non-published package that owns a lint script.
  prettier:check Required on every dev package, shared helper and internal consumer; must exclude Solidity.
  prettier:write Required on every dev package, shared helper and internal consumer; must exclude Solidity.
  prettier.config.js The only package-level Prettier config filename; references the root prettier.base.mjs.
                     Required at the workspace root too, beside the base it re-exports (NR-45's sole exception:
                     Prettier does not discover 'prettier.base.mjs', so sdk-level files need it).
  check:publint  Required on every dev owner of an npm-distributed package.
  test:consumer  Required on every dev owner of an npm-distributed package.
  fmt            Required on every dev package, shared helper and internal consumer.
  fmt:check      Required wherever fmt is.
  check          Required on every dev owner of an npm-distributed package.
  check:vendored-origin Required when the package declares vendored content.
  test           Required in every consumer registered in npm-manifest.json#consumerTests.
`,
    )
    .action(() => {
      selected = 'scripts';
    });
  check
    .command('lockfiles')
    .summary('Check that every package-lock.json sits only where allowed.')
    .description('Check that each package-lock.json sits where it belongs, and nowhere else.')
    .action(() => {
      selected = 'lockfiles';
    });
  check
    .command('makefile-installs')
    .summary('Check that Makefile install targets run installed-optionals.')
    .description(
      'Check that each Makefile target that installs an installation root runs check installed-optionals after it.',
    )
    .action(() => {
      selected = 'makefile-installs';
    });
  check
    .command('safechain-exclusions')
    .summary('Check that Makefile and workflow safe-chain exemptions match.')
    .description("Check that the Makefile's safe-chain exemption list equals the value of every workflow that sets it.")
    .action(() => {
      selected = 'safechain-exclusions';
    });
  check
    .command('consumer-lockfiles')
    .summary('Check that isolated consumer lockfiles pin current versions.')
    .description(
      'Check that every isolated consumer lockfile pins the published payloads at the versions.json versions.',
    )
    .action(() => {
      selected = 'consumer-lockfiles';
    });
  check
    .command('foundry')
    .summary('Check installed forge version against the manifest pin.')
    .description('Check the installed forge version against the one pinned in the manifest.')
    .action(() => {
      selected = 'foundry';
    });
  check
    .command('lint-policy')
    .summary('Check that Forge is the only Solidity linter configured.')
    .description('Check that Forge is the only Solidity linter in use.')
    .action(() => {
      selected = 'lint-policy';
    });
  check
    .command('cel')
    .summary('Evaluate all CEL rules against the workspace manifest.')
    .description('Evaluate the CEL rules of the workspace manifest: the rules its JSON Schema cannot express.')
    .action(() => {
      selected = 'cel';
    });
  check
    .command('json-schemas')
    .summary('Validate every committed JSON config file against its schema.')
    .description('Check every committed JSON config file against its schema.')
    .action(() => {
      selected = 'json-schemas';
    });
  check
    .command('manifest-coverage')
    .summary('Check that npm-manifest.json covers every package on disk.')
    .description('Check that the manifest lists every package on disk, and nothing that is not.')
    .action(() => {
      selected = 'manifest-coverage';
    });
  check
    .command('published-files')
    .summary('Check that published payloads whitelist the right files.')
    .description('Check that a published package ships exactly the files it is meant to.')
    .action(() => {
      selected = 'published-files';
    });
  check
    .command('vendored-origin')
    .summary('Check that vendored folders match their recorded origin.')
    .description('Check that copied-in folders still match the commit they were taken from.')
    .argument('[package]', "optional package key or selector with vendored copies (from 'list-vendored')")
    .action((packageSelector: string | undefined) => {
      vendoredPackageSelector = packageSelector;
      checkAllVendored = packageSelector === undefined;
    });
  check
    .command('tsconfig-paths')
    .summary('Check that paths referenced in tsconfig files exist.')
    .description('Check that paths written in tsconfig files really exist.')
    .action(() => {
      selected = 'tsconfig-paths';
    });
  check
    .command('commit-scope')
    .summary('Check that staged changes stay inside the SDK folder.')
    .description('Check that nothing outside the sdk folder is about to be committed.')
    .action(() => {
      selected = 'commit-scope';
    });
  check
    .command('tsc-mode')
    .summary('Check that solution-style tsconfigs use tsc -b build mode.')
    .description('Check that no script runs tsc against a tsconfig that only lists references.')
    .addHelpText(
      'after',
      `
Why:
  A solution-style tsconfig (empty 'files' plus 'references') only orchestrates other projects. Project
  mode loads it, checks zero files, and exits 0, so the script passes without type-checking anything.
  Build mode ('tsc -b') is the only driver that walks the references.
`,
    )
    .action(() => {
      selected = 'tsc-mode';
    });
  check
    .command('test-ports')
    .summary('Check test-ports.config.json ranges and suite port ownership.')
    .description('Check test-ports.config.json: one range per group, and tests that use exactly their ports.')
    .addHelpText(
      'after',
      `
Why:
  A test node started on a port that is already bound exits, and the test then talks to whatever else is
  listening, or skips. test-ports.config.json gives every such port one owner, so two suites never meet
  on one and can run at the same time.
`,
    )
    .action(() => {
      selected = 'test-ports';
    });
  check
    .command('env-vars')
    .summary('Check that every workspace env var is declared in npm-manifest.json.')
    .description('Check that npm-manifest.json lists every environment variable that the workspace reads or sets.')
    .addHelpText(
      'after',
      `
Why:
  An environment variable is an input that no signature shows. With one list, in npm-manifest.json, two
  parts of the workspace cannot give two names to the same thing, and a reader finds every variable.
  A variable that a tool defines goes to toolEnvVarNames, and every other one to envVarNames.
`,
    )
    .action(() => {
      selected = 'env-vars';
    });
  // Rendering a committed file from a config it reads: `--check` on each compares instead of writing.
  const generate = program
    .command('generate')
    .description('Rebuild a committed file from the config file it is derived from.');
  generate
    .command('exports')
    .summary('Generate package index and export tests from export.manifest.json.')
    .description("Write a package's index and export tests from its export manifest.")
    .argument('<manifest>', 'path to the package export.manifest.json file')
    .option('--check', 'compare the outputs against the manifest instead of writing them', false)
    .action((manifest: string, options: { readonly check: boolean }) => {
      generateExports = { exportManifestFile: resolve(manifest), check: options.check };
    });
  generate
    .command('chain-constants')
    .summary('Generate TypeScript chain constants from fhevm-chains.config.json.')
    .description('Write the TypeScript chain address list from fhevm-chains.config.json.')
    .option('--check', 'compare the face against the JSON instead of writing it', false)
    .action((options: { readonly check: boolean }) => {
      generateChainConstants = { check: options.check };
    });
  // Distinct from `generate`: these copy from a source of truth, or fetch from the protocol registry.
  const sync = program
    .command('sync')
    .description('Copy a tracked file back into line with the original it came from.');
  sync
    .command('vendored')
    .summary('Sync vendored local and pinned copies from their sources.')
    .description('Copy every vendored file from the package that owns the original.')
    .option('--check', 'compare instead of writing, and fail on any difference', false)
    .option('--digest', 'download the pinned trees and print the digest each one implies, writing nothing', false)
    .option(
      '--ci',
      'CI mode: check a pin marked "ci": "digest-only" against its recorded digest, without downloading it',
      false,
    )
    .addOption(
      new Option('--local', 'only the local copies: read no pinned tree, so no network is needed')
        .default(false)
        .conflicts(['digest', 'ci']),
    )
    .action(
      (options: {
        readonly check: boolean;
        readonly digest: boolean;
        readonly ci: boolean;
        readonly local: boolean;
      }) => {
        syncVendored = { check: options.check, digest: options.digest, ci: options.ci, local: options.local };
      },
    );
  sync
    .command('forge-std-doc')
    .summary('Sync and scaffold forge-fhevm-std API reference docs.')
    .description(
      'Check the forge-fhevm-std reference against the functions tagged @custom:api, both ways, and scaffold ' +
        'the file of a new one. Fails on an untagged API function, an api that does not match the source, a ' +
        'missing description or doc, or an api changed since its doc was reviewed.',
    )
    .option('--check', 'write nothing: a missing scaffold is a failure too', false)
    .option('--accept <ids...>', 'record that the doc of these functions was reviewed against their current api', [])
    .action((options: { readonly check: boolean; readonly accept: readonly string[] }) => {
      syncForgeStdDoc = { check: options.check, accept: options.accept };
    });
  sync
    .command('doc-versions')
    .summary('Sync generated version code blocks in product documentation.')
    .description(
      'Write each generated code block of the pages of a product from the template of its hidden marker, ' +
        "`<!-- generated: ... -->`: {{version}} is the version of the product's pkg/package.json, {{solidity}} the " +
        'floor of its @fhevm/solidity range (NR-103).',
    )
    .option('--check', 'write nothing, and fail on a block that differs from its template', false)
    .action((options: { readonly check: boolean }) => {
      syncDocVersions = { check: options.check };
    });
  sync
    .command('error-pages')
    .summary('Sync @fhevm/forge error reference pages from Solidity NatSpec.')
    .description(
      'Write the error pages of @fhevm/forge from the NatSpec of the sources: the errors of the package, its ' +
        'tagged setup failures, and the errors of the host contracts that its stack deploys (NR-107).',
    )
    .option('--check', 'write nothing, and fail on a page that differs, or an error with no @notice', false)
    .action((options: { readonly check: boolean }) => {
      syncErrorPages = { check: options.check };
    });
  sync
    .command('pinned')
    .summary('Sync pinned dependency specs from npm-manifest.json into packages.')
    .description(
      "Raise any pin a lockfile resolves newer than, then copy npm-manifest.json's pinned specs into every package.json that declares them.",
    )
    .option('--check', 'compare instead of writing, and fail on any difference', false)
    .action((options: { readonly check: boolean }) => {
      syncPinned = { check: options.check };
    });
  // Distinct from `sync`: this MOVES a pin, then syncs what follows from it.
  const bump = program.command('bump').description('Move a recorded pin, and everything derived from it.');
  bump
    .command('vendored')
    .summary('Bump pinned vendored sources under a package to a tag or commit.')
    .description(
      'Move every pinned vendored source under a package (key or key prefix) to a tag or a commit: manifest, digests, ' +
        'copies, package.json.',
    )
    .argument('<package>', "manifest key or key prefix owning pinned vendored copies (from 'list-vendored --pinned')")
    .option('--tag <tag>', 'the upstream tag to pin; with --commit, recorded only when it names that commit')
    .option('--repository <url>', 'which upstream, when the selection pins more than one')
    .option('--commit <sha>', 'pin this commit, recorded without a tag unless --tag names it (full 40-hex sha)')
    .option('--check', 'resolve and compare, and fail on any difference, writing nothing', false)
    .action(
      (
        selector: string,
        options: {
          readonly tag?: string;
          readonly repository?: string;
          readonly commit?: string;
          readonly check: boolean;
        },
      ) => {
        if (options.tag === undefined && options.commit === undefined) {
          throw new Error('bump vendored: pass --tag or --commit');
        }
        bumpVendored = { selector, ...options };
      },
    );
  sync
    .command('fhevm-chains')
    .summary('Fetch and pin chain addresses from the protocol registry.')
    .description('Fetch the latest chain addresses from the protocol registry.')
    .option('--latest', "pin to the registry's current HEAD", false)
    .option('--commit <sha>', 'pin to an explicit registry commit (full 40-hex sha)')
    .action((options: { readonly latest: boolean; readonly commit?: string }) => {
      syncFhevmChains = { commit: options.commit, latest: options.latest };
    });
  // hh-v2-constants: Hardhat 2 only, delete with hardhat/v2.
  sync
    .command('hh-v2-constants')
    .summary('Sync Hardhat 2 plugin constants.ts version from versions.json.')
    .description("Set the Hardhat 2 plugin's host-contracts-cleartext version in constants.ts from versions.json.")
    .option('--check', 'compare instead of writing, and fail on any difference', false)
    .action((options: { readonly check: boolean }) => {
      syncHhV2Constants = { check: options.check };
    });
  sync
    .command('package-json')
    .summary('Sort package.json top-level keys and scripts in manifest order.')
    .description(
      "Sort top-level entries and 'scripts' in each listed package.json ('workspaces' order is left alone); refuses frozen previous-generation files.",
    )
    .option('--check', 'compare instead of writing, printing the expected order on any difference', false)
    .action((options: { readonly check: boolean }) => {
      syncPackageJson = { check: options.check };
    });
  check
    .command('md-links')
    .summary('Check Markdown links across all tracked .md files via mlc.')
    .description(
      'Check the links of every .md file git does not ignore, with mlc. Skipped with a warning when mlc is not on PATH.',
    )
    .option('--offline', 'do not check web links', false)
    .action((options: { readonly offline: boolean }) => {
      checkMdLinks = { offline: options.offline };
    });
  // Network- and clock-dependent, so it is run by hand before a push and never from `make check`.
  check
    .command('safechain')
    .summary('Check committed lockfiles against safe-chain age and malware lists.')
    .description(
      "Check that safe-chain would let every committed lockfile install: no version younger than the minimum age, none on Aikido's malware list.",
    )
    .option('--min-age-hours <hours>', "safe-chain's minimum package age", '48')
    .action((options: { readonly minAgeHours: string }) => {
      checkSafechain = { minAgeHours: positiveInteger(options.minAgeHours, '--min-age-hours') };
    });
  check
    .command('fhevm-chains-origin')
    .summary('Check that chain addresses match the protocol registry HEAD.')
    .description("Check that the chain addresses match the protocol registry's latest commit.")
    .action(() => {
      checkFhevmChainsOrigin = true;
    });
  check
    .command('fhetest-consistency')
    .summary('Check fhetest-deployments.json consistency with chains and tests.')
    .description(
      'Check that each entry of fhetest-deployments.json is seeded at or after its deployment block and names a host of fhevm-chains.config.json with its chain id, and that every block ALL_TESTS.json pins for a forge-fhevm-std fork test is at or after its seededAtBlock.',
    )
    .action(() => {
      checkFhetestConsistency = true;
    });
  // Network-dependent: it needs the RPC of each chain, with archive state. Run by hand, never from `make ci`.
  check
    .command('fhetest-deployments')
    .summary('Verify fhetest deployedAtBlock and seededAtBlock on live chains.')
    .description(
      'Prove on the live chains that deployedAtBlock and seededAtBlock of fhetest-deployments.json are exact: absent at the block before, present at the block.',
    )
    .option('--chain <key>', 'only the deployment of this host (bsc_testnet) or this group.host (testnet.bsc_testnet)')
    .action((options: { readonly chain?: string }) => {
      checkFhetestDeployments =
        options.chain === undefined
          ? {}
          : {
              chain: options.chain,
            };
    });
  // Network-dependent: it reads every host contract on its live chain. Run by hand, never from `make ci`.
  check
    .command('host-contract-versions')
    .summary('Verify live host contract getVersion() against vendored sources.')
    .description(
      'Check on mainnet, BNB mainnet, Sepolia and BNB testnet that every host contract answers getVersion() with exactly the version its vendored source declares, in the current generation of host-contracts-cleartext.',
    )
    .option('--chain <key>', 'only this live host (bsc_testnet) or this group.host (testnet.bsc_testnet)')
    .action((options: { readonly chain?: string }) => {
      checkHostContractVersions =
        options.chain === undefined
          ? {}
          : {
              chain: options.chain,
            };
    });
  // Distinct from `sync` and `bump`: this asks the registry, not a file in the tree, where each floor goes.
  const update = program.command('update').description('Move dependency ranges to newer published versions.');
  update
    .command('dependencies')
    .summary('Raise ^/~ dependency floors to newer aged versions and relock.')
    .description(
      'Raise every ^/~ floor to the newest in-range version older than the minimum age, then relock to exactly that. Published packages: devDependencies only; peers and pins never.',
    )
    .option('--min-age-hours <hours>', 'ignore versions published more recently than this', '72')
    .option('--dry-run', 'print the planned floors, writing nothing', false)
    .action((options: { readonly minAgeHours: string; readonly dryRun: boolean }) => {
      updateDependencies = {
        minAgeHours: positiveInteger(options.minAgeHours, '--min-age-hours'),
        dryRun: options.dryRun,
      };
    });
  program
    .command('install-forge-dependencies')
    .summary('Install Foundry Solidity dependencies for one or all packages.')
    .description('Install Solidity dependencies for one package, or for all of them.')
    .argument('[package]', "optional Foundry package key or name (from 'list-packages')")
    .action((packageSelector: string | undefined) => {
      forgeDependencyPackageSelector = packageSelector;
      installAllForgeDependencies = packageSelector === undefined;
    });
  program
    .command('clean-forge-dependencies')
    .summary('Delete installed Foundry Solidity dependency folders.')
    .description('Delete installed Solidity dependency folders, after asking you to confirm.')
    .argument('[package]', "optional Foundry package key or name (from 'list-packages')")
    .option('--dry-run', 'list what would go, delete nothing', false)
    .option('-f, --force', 'skip the confirmation prompt; required when stdin is not a terminal', false)
    .action((packageSelector: string | undefined, options: { readonly dryRun: boolean; readonly force: boolean }) => {
      cleanForgeDependencies = { packageSelector, dryRun: options.dryRun, force: options.force };
    });
  program
    .command('list-forge-std-api')
    .summary('Print public forge-fhevm-std functions grouped by contract as JSON.')
    .description(
      'Print, as JSON, the functions of forge-fhevm-std that a test can call, grouped by contract. ' +
        'Fails when one is named with the "_" prefix, which is for private functions only.',
    )
    .action(() => {
      listForgeStdApiSelected = true;
    });
  program
    .command('list-path-fields')
    .summary('List manifest schema string fields with their TOPOD-17 path pattern.')
    .description(
      'List every workspace-manifest schema string field known to TOPOR-02 with its TOPOD-17 path pattern or "not a path".',
    )
    .action(() => {
      listPathFieldsSelected = true;
    });
  program
    .command('list-lockfiles')
    .summary('List committed package-lock.json files or their downloaded nodes.')
    .description(
      "List each committed package-lock.json, one line each: path, holder, the holder's kind (no entry when no " +
        'manifest entry has that key), and consumer for a consumer lockfile.',
    )
    .option(
      '--downloaded <lockfile>',
      'list instead the downloaded nodes of this lockfile: node key, package@version, resolved',
    )
    .action((options: { readonly downloaded?: string }) => {
      listLockfilesSelected = { downloaded: options.downloaded };
    });
  program
    .command('list-consumers')
    .summary('List every registered consumer test project with its payload and lockfile.')
    .description(
      'List every registered consumer in npm-manifest.json#consumerTests with its payload, dev owner, format, and lockfile.',
    )
    .action(() => {
      listConsumersSelected = true;
    });
  program
    .command('list-packages')
    .summary('List packages declared in npm-manifest.json or discovered on disk.')
    .description('List every package the manifest knows about, with its kind.')
    .option(
      '--discovered',
      'list instead the packages that git sees under the root, one key per line: the set the manifest must cover',
      false,
    )
    .action((options: { readonly discovered: boolean }) => {
      listPackagesSelected = true;
      listDiscoveredPackages = options.discovered;
    });
  program
    .command('list-vendored')
    .summary('List vendored copies, their sources, pins, digests, and reasons.')
    .description(
      'List the vendored copies of npm-manifest.json, one line each: folder, local or pinned, source, the files ' +
        'of a local copy, the deployed tree of a pinned one, the copy owner, and the command that writes it.',
    )
    .addOption(new Option('--pinned', 'only the pinned copies').default(false).conflicts(['local']))
    .addOption(new Option('--local', 'only the local copies').default(false).conflicts(['pins']))
    .option(
      '--pins',
      'one line per pinned copy instead: its generation, its pin, and whether the copy on disk has its recorded ' +
        'digest (matches, differs or missing)',
      false,
    )
    .addOption(
      new Option(
        '--reasons',
        'one line per copy instead: its entry and kind, the package of the manifest that ships its source and its ' +
          'kind (none for a pinned copy), and its reason',
      )
        .default(false)
        .conflicts(['pins']),
    )
    .action(
      (options: {
        readonly pinned: boolean;
        readonly local: boolean;
        readonly pins: boolean;
        readonly reasons: boolean;
      }) => {
        listVendored = { pinned: options.pinned, local: options.local, pins: options.pins, reasons: options.reasons };
      },
    );
  program
    .command('path-status')
    .summary('Inspect a workspace path: package, editability, and ownership.')
    .description(
      'Tell where a path sits: its package, kind, where to install it, its dev owner, whether it may leave the ' +
        'workspace (sensitive), and whether you may edit it in place. Exit 0: editable or outside-manifest (no ' +
        'known reason not to edit it, which proves nothing). Exit 1: ignored (git ignores it), frozen (a previous generation), ' +
        'vendored (a copy that a command refreshes), generated (a declared generated path: rerun its command) or ' +
        `do-not-edit (a lockfile, or its first ${BANNER_LINES} lines, within the first ` +
        `${HEAD_BYTES.toLocaleString('en-US')} bytes, say so). Exit 2: outside the workspace root. For a folder, ` +
        'one contains line counts what lies below that is published or not editable; --show or -v lists them. ' +
        'install in: where to run npm install when it is not the workspace root (.), or none when nothing ' +
        'installs the package on its own; sensitive: the path may leave the workspace. source: where a vendored ' +
        'path takes its content from; copied to: each local copy of a source file, with the command to run after an edit.',
    )
    .argument('<path>', 'file or folder path inside the workspace root')
    .option(
      '--show <kinds>',
      `list the contains items of these kinds, comma-separated: ${CONTAINED_KINDS.join(', ')}`,
      parseContainedKinds,
    )
    .option(
      '--json',
      'print one JSON object instead of the lines: every field, reasons, copiedTo and contains as arrays, each ' +
        'contains item with its kind, count and text; the exit code is the same',
      false,
    )
    .action((path: string, options: { readonly show?: readonly ContainedKind[]; readonly json: boolean }) => {
      pathStatusPath = path;
      pathStatusShow = options.show;
      pathStatusJson = options.json;
    });
  program
    .command('commands')
    .summary('List, search, or inspect every CLI command, its args, and metadata.')
    .description(
      'Discover CLI commands (core, repo-plugin, and test-engine) without reading source code. ' +
        'With no arguments, prints a compact 1-line catalog of every documented command. ' +
        'With <path...> (e.g. "commands check distribution exists"), prints the full contract and help for that command or group.',
    )
    .argument('[path...]', 'optional command or group path to inspect (e.g. check distribution exists)')
    .option('--group <prefix>', 'filter catalog to commands under this path prefix (e.g. "check distribution")')
    .addOption(new Option('--owner <owner>', 'filter catalog by command ownership').choices(['core', 'repo-plugin']))
    .option('--search <term>', 'case-insensitive search across path, summary, description, args, and options')
    .option(
      '--rule-check <id>',
      'list commands that check rule <id> (always includes check --rule <id>, plus ENFORCED_RULES)',
    )
    .option('--rule', 'with "commands check --rule": inspect the runnable "check --rule" command', false)
    .option('--json', 'print deterministic JSON descriptors instead of text', false)
    .addHelpText(
      'after',
      `
Catalog format:
  <usage>  [<owner> | writes:<scope> | net:<yes|no> | <rules>]  <summary>
    owner   core (ships with the core engine) or repo-plugin (provided by the host repository)
    writes  none (read-only), local (modifies local files), or remote (pushes/publishes externally)
    net     yes (performs network I/O) or no (offline); run "commands <path>" to see flag overrides (e.g. --check -> writes:none)
    rules   comma-separated rule IDs enforced by this command (omitted when none)
${GLOSSARY_HINT}`,
    )
    .action(
      (
        path: readonly string[],
        options: {
          readonly group?: string;
          readonly owner?: CommandOwner;
          readonly search?: string;
          readonly ruleCheck?: string;
          readonly rule: boolean;
          readonly json: boolean;
        },
      ) => {
        commandsQuery = {
          path,
          group: options.group,
          owner: options.owner,
          search: options.search,
          ruleCheck: options.ruleCheck,
          ...(options.rule ? { rule: true } : {}),
          json: options.json,
        };
      },
    );
  program
    .command('reg')
    .summary('Query rule-book definitions, rules, how-tos, issues, and kinds.')
    .description('Print one entry of the rule books, such as TOPOD-02, or with --section one of its sections only.')
    .argument('[id]', "rule-book entry or sub-rule ID such as TOPOD-02 or TOPOR-01.2 (from 'reg --list')")
    .option('--section <name>', 'print only the text under this ## heading, in any case, such as definition')
    .option('--sections', 'print the ## section names of the entry, one per line, as --section takes them', false)
    .option('--exists', 'print nothing; exit 0 if the ID (and the --section) exists, 1 if not', false)
    .option(
      '--list [head]',
      'print every ID, one per line; with <head>, such as TOPOD, only the IDs of that book; with the prefix of an ' +
        'area, such as TOPO, its definitions, then its rules, then its how-tos; with a rule ID, such as TOPOR-01, ' +
        'its sub-rule IDs. ' +
        'Exit 1 when <head> names no book and no area',
    )
    .option('--kinds', 'print every discovered registry kind (from reg-<kind>/KIND.json), one per line', false)
    .option('--kind <kind>', 'with --list, keep only books of this kind, such as issues, rules, definitions, or howtos')
    .option(
      '--severity <levels>',
      `with --list, keep only issues with one of these comma-separated severities: ${ISSUE_SEVERITIES.join(', ')}`,
    )
    .action((id: string | undefined, options: RawRegOptions) => {
      regQuery = regCommandInput({
        id,
        options,
      });
    });
  program
    .command('scaffold')
    .summary('Copy a package out as a standalone registry-installable project.')
    .description('Copy a package out as a standalone project a user could install from a registry.')
    .argument('<package>', "manifest key, package name, or payload selector to scaffold (from 'list-packages')")
    .requiredOption('-o, --out <path>', 'directory to write the project into')
    // Defaulted, because scaffolding exists to rehearse a user install against locally built packages,
    // and npmjs cannot serve those. Pass the flag to point somewhere else.
    .option(
      '--registry <url>',
      "install @fhevm packages from this registry; 'npmjs' means the public one",
      'http://127.0.0.1:4873',
    )
    .option('-f, --force', 'replace the output directory when it already has files in it', false)
    .action(
      (
        packageSelector: string,
        options: { readonly out: string; readonly registry?: string; readonly force: boolean },
      ) => {
        scaffoldOptions = {
          selector: packageSelector,
          out: resolve(options.out),
          registry: options.registry,
          force: options.force,
        };
      },
    );
  // One level of nesting, in the shape FHEVM_NPM_CLI_PLAN.md gives the whole CLI: `version` groups the
  // commands about sdk/versions.json and prints its own usage when called bare. Completion lists the
  // group as one word; completing its subcommands belongs to that plan's renderer work.
  const version = program
    .command('version')
    .description('Read or update versions.json, the one file holding every published version.');
  version
    .command('list')
    .summary('List published packages with central versions and destinations.')
    .description(
      'List every published package with its authoritative central version from versions.json (VERSD-01), its derived ' +
        'package.json version (VERSD-02), and its distribution channels (npm, npm:none, git:one-way, git:two-way, soldeer).',
    )
    .option('--check-npmjs', 'ask registry.npmjs.org whether each npm-distributed version is published', false)
    .option('--json', 'print the entries as JSON instead of a table', false)
    .option(
      '--places',
      'list each derived place of each package instead (VERSD-02): file, field, value, writer, owning rule',
      false,
    )
    .action((options: { readonly checkNpmjs: boolean; readonly json: boolean; readonly places: boolean }) => {
      if (options.places && options.checkNpmjs) throw new Error('--places and --check-npmjs do not combine');
      listVersions = { checkNpmjs: options.checkNpmjs, json: options.json, places: options.places };
    });
  version
    .command('releases')
    .summary('List VERSD-04 releases and tags of one published package.')
    .description(
      'List the releases of a package (VERSD-04), lowest first: version, tag, release commit, and whether HEAD ' +
        'reaches it. Example: version releases ./path/to/pkg.',
    )
    .argument(
      '<key>',
      "npm-manifest.json#packages key ('./...', leading './' optional) with a central version (from 'version list')",
    )
    .option('--json', 'print the releases as JSON instead of lines', false)
    .action((key: string, options: { readonly json: boolean }) => {
      versionReleases = { key, json: options.json };
    });
  version
    .command('check')
    .summary('Check versions.json and all derived versions against it.')
    .description('Check VERSR-01.1 to .3 and VERSR-02.1 to .4: versions.json, and every derived version against it.')
    .action(() => {
      versionCheckSelected = true;
    });
  version
    .command('apply')
    .summary('Propagate central versions from versions.json to derived places.')
    .description(
      'Set each derived version (VERSD-02) to its central version in versions.json, then the generated version ' +
        'blocks of the doc pages; not the Hardhat 2 constants: run `sync hh-v2-constants` after it. Runs, --dry-run ' +
        'included, only when the one change under the workspace root is an unstaged versions.json, or on a clean tree.',
    )
    .option(
      '--dry-run',
      'print the central edit and the derived writes, not the doc pages, without changing any file',
      false,
    )
    .option('--check-npmjs', 'refuse a changed npm-distributed version that registry.npmjs.org already has', false)
    .option(
      '--allow-downgrade',
      'accept a central version that does not increase against HEAD, for one that was never published; pair with ' +
        '--check-npmjs. A central version that breaks VERSR-04.1 is refused all the same',
      false,
    )
    .action((options: { readonly dryRun: boolean; readonly checkNpmjs: boolean; readonly allowDowngrade: boolean }) => {
      versionApply = {
        dryRun: options.dryRun,
        checkNpmjs: options.checkNpmjs,
        allowDowngrade: options.allowDowngrade,
      };
    });
  program
    .command('consumer-test')
    .summary('Install and test one commit of a Git destination as a user.')
    .description(
      'Install one commit of a Git destination as its README tells a user, in an empty temporary folder, and use it ' +
        '(DISTD-16). By git.content.kind: tree, Foundry installs it and runs the README quickstart ' +
        '(scripts/forge-consumer-test.sh); rendered, the commit is cloned, then safe-chain npm install, npx hardhat ' +
        'compile, npx hardhat test. Read-only: nothing is pushed. Example: consumer-test ' +
        './path/to/pkg --from <github-org>/<mirror-repo> --commit <40-hex sha>.',
    )
    .argument(
      '<key>',
      "npm-manifest.json#packages key ('./...', leading './' optional) with a git destination (from 'version list')",
    )
    .requiredOption(
      '--from <repository>',
      'owner/name on GitHub, a git URL, or a local folder holding a git repository',
    )
    .requiredOption('--commit <sha>', 'the full 40-hex commit to test')
    .option('--backfill <tag>', 'tree only: a release tagged before the README had its consumer-test markers')
    .option('--keep', 'keep the temporary project afterwards', false)
    .action(
      (
        key: string,
        options: { readonly from: string; readonly commit: string; readonly backfill?: string; readonly keep: boolean },
      ) => {
        consumerTestRequest = { key, ...options };
      },
    );
  program
    .command('mirror')
    .summary('Run one step of the one-way Git mirror engine, or two-way import.')
    .description(
      'The mirroring engine, one-way (DISTD-16, DISTR-11): run one step for one release tag vX.Y.Z, or with --all for every ' +
        "release of this branch's line from git.history.since (DISTD-08). Steps, in order: " +
        MIRROR_STEPS.join(', ') +
        '. Each step reads the destination first and skips what is done. verify rebuilds the local preview and the ' +
        "release commit the destination's line holds, and compares. main moves the destination's main forward to its " +
        'highest published release. Only publish creates a tag. Example: mirror verify ./path/to/pkg ' +
        '--all --dry-run. Two-way (DISTD-11): mirror import <key> [--dry-run] merges ' +
        "the destination's main into the payload of this repository and records git.sync.base; it stops on a " +
        'rewritten destination, on an owned value changed since base, and on a conflict, for a person.',
    )
    .addArgument(
      new Argument('<step>', `one-way mirror step, or 'import' for two-way import`).choices([
        ...MIRROR_STEPS,
        'import',
      ]),
    )
    .argument(
      '<key>',
      "npm-manifest.json#packages key ('./...', leading './' optional) with a git destination (from 'version list'; two-way for 'import')",
    )
    .argument('[tag]', "release tag 'vX.Y.Z' (from 'version releases <key>'); omit with --all or step 'import'")
    .option(
      '--all',
      "every release of this branch's line from git.history.since (DISTD-08); stops at the first failure",
      false,
    )
    .option('--dry-run', 'run every check, write nothing: print each write instead', false)
    .option('--mirror <owner/name>', "the destination on GitHub (default: the entry's git.repository)")
    .option('--remote <url>', 'a git URL instead of github.com/<mirror>, for tests')
    .option('--source <remote>', 'the git remote of this repository for the preview and the source tag', 'origin')
    .option('--branch <name>', 'the line branch (default release/X.Y.x)')
    .option('--backfill', 'the consumer test of a release that predates its README markers', false)
    .option('--merge-pr', 'push: merge the mirror PR with a merge commit pinned to the tested commit', false)
    .action(
      (
        step: string,
        key: string,
        tag: string | undefined,
        options: {
          readonly all: boolean;
          readonly dryRun: boolean;
          readonly mirror?: string;
          readonly remote?: string;
          readonly source: string;
          readonly branch?: string;
          readonly backfill: boolean;
          readonly mergePr: boolean;
        },
      ) => {
        if (step === 'import') {
          // Two-way (DISTD-11): theirs into this repository; no tag, no write outside this repository.
          if (tag !== undefined || options.all) throw new Error('mirror import takes a key only, no tag and no --all');
          importRequest = { key, dryRun: options.dryRun };
          return;
        }
        if (!(MIRROR_STEPS as readonly string[]).includes(step)) {
          throw new Error(`mirror: unknown step '${step}'; use one of ${MIRROR_STEPS.join(', ')}, import`);
        }
        if ((tag === undefined) === !options.all) {
          throw new Error('mirror: pass exactly one of a tag vX.Y.Z and --all');
        }
        const { all, ...rest } = options;
        mirrorRequest = { step: step as MirrorStep, key, ...(tag === undefined ? {} : { tag }), all, options: rest };
      },
    );
  // The distribution group: where a payload goes (DISTD-01), and whether the manifest lets it go there.
  const distribution = program
    .command('distribution')
    .description('Ask the manifest where a payload may go. Only reads files, never changes them.');
  distribution
    .command('can-publish')
    .summary('Publish guard: check if a payload may ship to a destination.')
    .description(
      'The publish guard (DISTD-15): allows the payload to go to the destination when npm-manifest.json permits it ' +
        '(--to npm: npm-published, npm.release here; --to git or --to soldeer: its distribution names that ' +
        'destination) and, with --ref, the ref is the release branch of the current generation. Each workflow job ' +
        'that publishes to npmjs.com runs it first (DISTR-06). Example: distribution can-publish ' +
        './path/to/pkg --to npm --ref "$GITHUB_REF".',
    )
    .argument(
      '<key>',
      "npm-manifest.json#packages key ('./...', leading './' optional) of a distribution entry (from 'version list')",
    )
    .requiredOption('--to <destination>', `the destination: ${PUBLISH_DESTINATIONS.join(', ')}`)
    .option('--ref <ref>', 'the ref of the run, such as refs/heads/release/0.14.x; refused unless the release branch')
    .action((key: string, options: { readonly to: string; readonly ref?: string }) => {
      const to = PUBLISH_DESTINATIONS.find((destination) => destination === options.to);
      if (to === undefined) throw new Error(`--to ${options.to}: use one of ${PUBLISH_DESTINATIONS.join(', ')}`);
      canPublishRequest = { key, to, ...(options.ref === undefined ? {} : { ref: options.ref }) };
    });
  // The publication group: what npmjs.com will see, and in which order payloads must get there.
  const publish = program
    .command('publish')
    .description('Preview and test what npm would publish. Never actually publishes anything.');
  publish
    .command('order')
    .summary('Print npm-published payloads in topological publish order.')
    .description('Print the order the packages have to be published in.')
    .action(() => {
      publishOrderSelected = true;
    });
  publish
    .command('render')
    .summary('Preview a payload package.json as npmjs.com would see it.')
    .description("Show a package's package.json exactly as npmjs.com would see it.")
    .argument('<payload>', "published payload key or package name (from 'publish order' or 'version list')")
    .option('--json', 'print the full rendered package.json instead of a diff', false)
    .action((payload: string, options: { readonly json: boolean }) => {
      publishRender = { payload, json: options.json };
    });
  publish
    .command('pack')
    .summary('Build the npm publish tarball for one payload.')
    .description('Build the tarball npm would publish, and print where it was saved.')
    .argument('<payload>', "published payload key or package name (from 'publish order' or 'version list')")
    .option('-o, --out-dir <dir>', 'override npm-manifest.json#tarballs.relPath')
    .action((payload: string, options: { readonly outDir?: string }) => {
      publishPack = { payload, outDir: options.outDir };
    });
  publish
    .command('check')
    .summary('Verify a packed tarball is safe to publish to npmjs.com.')
    .description(
      'Check that the tarball `publish pack` built is safe to publish. It builds none: run `publish pack <payload>` first, ' +
        'else it exits 2.',
    )
    .argument('<payload>', "published payload key or package name (from 'publish order' or 'version list')")
    .option(
      '-o, --out-dir <dir>',
      'where `publish pack` put the tarball; defaults to npm-manifest.json#tarballs.relPath',
    )
    .option('--check-npmjs', 'consult registry.npmjs.org', false)
    .option('--retries <n>', 'attempts for a dependency version the registry does not have yet', '5')
    .option('--retry-delay <seconds>', 'pause between attempts', '10')
    .option(
      '--audit',
      'install the tarball alone, peers excluded, in a throwaway project and run npm audit on it (implies --check-npmjs)',
      false,
    )
    .option('--audit-level <level>', `lowest severity that fails --audit: ${auditLevels.join(', ')}`, 'high')
    .action(
      (
        payload: string,
        options: {
          readonly outDir?: string;
          readonly checkNpmjs: boolean;
          readonly retries: string;
          readonly retryDelay: string;
          readonly audit: boolean;
          readonly auditLevel: string;
        },
      ) => {
        if (!isAuditLevel(options.auditLevel)) {
          throw new Error(`--audit-level expects one of ${auditLevels.join(', ')}, got '${options.auditLevel}'`);
        }
        publishCheck = {
          payload,
          outDir: options.outDir,
          checkNpmjs: options.checkNpmjs,
          retries: positiveInteger(options.retries, '--retries'),
          retryDelaySeconds: positiveInteger(options.retryDelay, '--retry-delay'),
          ...(options.audit ? { auditLevel: options.auditLevel } : {}),
        };
      },
    );
  publish
    .command('rehearse')
    .summary('Pack, check, query npm, and audit every release payload.')
    .description(
      'Pack, check, ask the registry and audit every payload a release publishes, before any is on npm. The set: every payload with distribution.npm.release here.',
    )
    .option('--audit-level <level>', `lowest severity that fails the audit: ${auditLevels.join(', ')}`, 'high')
    .option('-o, --out-dir <dir>', 'where the tarballs go; defaults to npm-manifest.json#tarballs.relPath')
    .action((options: { readonly auditLevel: string; readonly outDir?: string }) => {
      if (!isAuditLevel(options.auditLevel)) {
        throw new Error(`--audit-level expects one of ${auditLevels.join(', ')}, got '${options.auditLevel}'`);
      }
      publishRehearse = { auditLevel: options.auditLevel, outDir: options.outDir };
    });
  program
    .command('test-consumer')
    .summary('Install and run isolated consumer test projects for payloads.')
    .description('Install a test project that uses a package the way a real user would.')
    .argument('[package]', "optional consumer key, package name, payload, or dev owner (from 'list-consumers')")
    .option('-a, --all', 'run every registered consumer, serially, in source order', false)
    .option('-o, --output <path>', 'persistent installation directory')
    .option('--test-file <path>', "select one fixture-relative file for the consumer's 'test:file' script")
    .option(
      '--build-linked-dependencies',
      'ask the SDK Makefile to build dev owners of direct and recursively linked local candidates',
      false,
    )
    .option('--run', "run the consumer's 'test' script after installation", false)
    .option(
      '--ci',
      'refuse a non-member consumer that has no committed lockfile (a committed lockfile is always replayed)',
      false,
    )
    .option('-f, --force', 'replace an existing output directory', false)
    .action((packageSelector: string | undefined, options: RawTestConsumerOptions) => {
      testConsumer = {
        packageSelector,
        all: options.all,
        output: options.output,
        testFile: options.testFile,
        force: options.force,
        buildLinkedDependencies: options.buildLinkedDependencies,
        run: options.run,
        ci: options.ci,
      };
    });
  program
    .command('test-consumer-regenerate-package-lock')
    .summary('Regenerate package-lock.json for standalone consumer tests.')
    .description('Rebuild the package-lock.json of the standalone test projects.')
    .argument('[package]', "optional consumer fixture or dev-owner selector (from 'list-consumers')")
    .option(
      '--fresh',
      'resolve every dependency again from no lock, instead of updating the committed one; moves every in-range version',
      false,
    )
    .action((packageSelector: string | undefined, options: { readonly fresh: boolean }) => {
      regenerateConsumerPackageLocks = true;
      regenerateConsumerPackageLockSelector = packageSelector;
      regenerateConsumerPackageLocksFresh = options.fresh;
    });

  // Dynamically attach CLI commands declared by active plugins (built-in or repo-local).
  for (const { pluginName, commandPath, definition } of collectPluginCommands(plugins)) {
    let parent = program;
    for (const segment of definition.path.slice(0, -1)) {
      const existing = parent.commands.find((c) => c.name() === segment);
      if (existing !== undefined) {
        if (existing.commands.length === 0) {
          throw new Error(
            `plugin '${pluginName}' CLI command '${commandPath}' cannot nest under existing leaf command '${segment}'`,
          );
        }
        parent = existing;
      } else {
        parent = parent.command(segment).description(`Commands provided by plugin '${pluginName}'.`);
      }
    }
    const leafName = definition.path[definition.path.length - 1]!;
    if (parent.commands.some((c) => c.name() === leafName)) {
      throw new Error(`plugin '${pluginName}' collides with existing CLI command '${commandPath}'`);
    }
    const cmd = parent.command(leafName).summary(definition.summary).description(definition.description);
    for (const arg of definition.arguments ?? []) {
      cmd.argument(arg.name, arg.description);
    }
    for (const opt of definition.options ?? []) {
      if (opt.defaultValue !== undefined) {
        const defaultValue: string | boolean | string[] =
          typeof opt.defaultValue === 'string' || typeof opt.defaultValue === 'boolean'
            ? opt.defaultValue
            : [...opt.defaultValue];
        cmd.option(opt.flags, opt.description, defaultValue);
      } else {
        cmd.option(opt.flags, opt.description);
      }
    }
    const argCount = definition.arguments?.length ?? 0;
    cmd.action((...actionArgs: unknown[]) => {
      const positional = actionArgs.slice(0, argCount).map((value) => {
        if (value === undefined) return undefined;
        if (Array.isArray(value)) return value.map((item) => String(item));
        return String(value);
      });
      const parsedOptions = (actionArgs[argCount] as Record<string, unknown> | undefined) ?? {};
      pluginCommandSelection = {
        pluginName,
        pluginCommand: definition,
        args: positional,
        options: parsedOptions,
        check: parsedOptions['check'] === true,
      };
    });
  }

  const mergedEnforcedRules = mergePluginEnforcedRules(plugins);
  const mergedRequiredOptions = mergePluginRequiredOptions(plugins);
  const mergedMetadata = mergePluginCommandMetadata(plugins);

  addRuleIdOption(
    program,
    mergedEnforcedRules,
    (commandPath) => {
      ran.commandPath = commandPath;
    },
    mergedRequiredOptions,
  );
  attachExitCodesHelp(program, [], undefined, mergedMetadata);

  const result = (): CliOptions => {
    if (
      selected === undefined &&
      pluginCommandSelection === undefined &&
      !checkAllVendored &&
      vendoredPackageSelector === undefined &&
      !installAllForgeDependencies &&
      forgeDependencyPackageSelector === undefined &&
      cleanForgeDependencies === undefined &&
      !listConsumersSelected &&
      !listForgeStdApiSelected &&
      !listPathFieldsSelected &&
      !listPackagesSelected &&
      listLockfilesSelected === undefined &&
      listVendored === undefined &&
      pathStatusPath === undefined &&
      commandsQuery === undefined &&
      regQuery === undefined &&
      checkRuleId === undefined &&
      scaffoldOptions === undefined &&
      listVersions === undefined &&
      versionReleases === undefined &&
      !versionCheckSelected &&
      versionApply === undefined &&
      !publishOrderSelected &&
      publishRender === undefined &&
      publishPack === undefined &&
      canPublishRequest === undefined &&
      !distributionGuardsSelected &&
      npmEqualsGitRequest === undefined &&
      destinationRequest === undefined &&
      consumerTestRequest === undefined &&
      mirrorRequest === undefined &&
      gitSyncRequest === undefined &&
      importRequest === undefined &&
      publishCheck === undefined &&
      publishRehearse === undefined &&
      !regenerateConsumerPackageLocks &&
      testConsumer === undefined &&
      syncVendored === undefined &&
      syncForgeStdDoc === undefined &&
      syncDocVersions === undefined &&
      syncErrorPages === undefined &&
      syncPackageJson === undefined &&
      syncPinned === undefined &&
      bumpVendored === undefined &&
      generateExports === undefined &&
      generateChainConstants === undefined &&
      syncFhevmChains === undefined &&
      syncHhV2Constants === undefined && // hh-v2-constants
      !checkFhevmChainsOrigin &&
      !checkFhetestConsistency &&
      checkFhetestDeployments === undefined &&
      checkHostContractVersions === undefined &&
      checkMdLinks === undefined &&
      checkSafechain === undefined &&
      updateDependencies === undefined
    ) {
      program.help({ error: true });
      throw new Error('unreachable');
    }
    const options = program.opts<RawOptions>();
    const workspaceRoot = resolve(options.root);
    if (checkRuleId !== undefined) {
      return {
        command: 'check-rule',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ruleId: checkRuleId,
        pack: checkRulePack,
        ...(checkRuleBase === undefined ? {} : { base: checkRuleBase }),
        json: checkRuleJson,
      };
    }
    if (commandsQuery !== undefined) {
      return {
        command: 'commands',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        query: commandsQuery,
      };
    }
    if (regQuery !== undefined) {
      return {
        command: 'reg',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        query: regQuery,
      };
    }
    if (syncPackageJson !== undefined) {
      return {
        command: 'sync-package-json',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncPackageJson,
      };
    }
    if (syncPinned !== undefined) {
      return {
        command: 'sync-pinned',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncPinned,
      };
    }
    if (syncErrorPages !== undefined) {
      return {
        command: 'sync-error-pages',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncErrorPages,
      };
    }
    if (syncDocVersions !== undefined) {
      return {
        command: 'sync-doc-versions',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncDocVersions,
      };
    }
    if (syncForgeStdDoc !== undefined) {
      return {
        command: 'sync-forge-std-doc',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncForgeStdDoc,
      };
    }
    if (syncVendored !== undefined) {
      return {
        command: 'sync-vendored',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncVendored,
      };
    }
    if (bumpVendored !== undefined) {
      return {
        command: 'bump-vendored',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...bumpVendored,
      };
    }
    if (syncFhevmChains !== undefined) {
      return {
        command: 'sync-fhevm-chains',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncFhevmChains,
      };
    }
    // hh-v2-constants: Hardhat 2 only, delete with hardhat/v2.
    if (syncHhV2Constants !== undefined) {
      return {
        command: 'sync-hh-v2-constants',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...syncHhV2Constants,
      };
    }
    if (pluginCommandSelection !== undefined) {
      return {
        command: 'plugin-command',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...pluginCommandSelection,
      };
    }
    if (checkMdLinks !== undefined) {
      return {
        command: 'check-md-links',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...checkMdLinks,
      };
    }
    if (checkSafechain !== undefined) {
      return {
        command: 'check-safechain',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...checkSafechain,
      };
    }
    if (updateDependencies !== undefined) {
      return {
        command: 'update-dependencies',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...updateDependencies,
      };
    }
    if (checkFhetestConsistency) {
      return {
        command: 'check-fhetest-consistency',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (checkFhetestDeployments !== undefined) {
      return {
        command: 'check-fhetest-deployments',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...checkFhetestDeployments,
      };
    }
    if (checkHostContractVersions !== undefined) {
      return {
        command: 'check-host-contract-versions',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...checkHostContractVersions,
      };
    }
    if (checkFhevmChainsOrigin) {
      return {
        command: 'check-fhevm-chains-origin',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (generateChainConstants !== undefined) {
      return {
        command: 'generate-chain-constants',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...generateChainConstants,
      };
    }
    if (generateExports !== undefined) {
      return {
        command: 'generate-exports',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...generateExports,
      };
    }
    if (regenerateConsumerPackageLocks) {
      return {
        command: 'test-consumer-regenerate-package-lock',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        packageSelector: regenerateConsumerPackageLockSelector,
        fresh: regenerateConsumerPackageLocksFresh,
      };
    }
    if (checkAllVendored || vendoredPackageSelector !== undefined) {
      return {
        command: 'check-vendored-origin',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        packageSelector: vendoredPackageSelector,
      };
    }
    if (cleanForgeDependencies !== undefined) {
      return {
        command: 'clean-forge-dependencies',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...cleanForgeDependencies,
      };
    }
    if (installAllForgeDependencies || forgeDependencyPackageSelector !== undefined) {
      return {
        command: 'install-forge-dependencies',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        packageSelector: forgeDependencyPackageSelector,
      };
    }
    if (testConsumer !== undefined) {
      return {
        command: 'test-consumer',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...testConsumer,
      };
    }
    if (listConsumersSelected) {
      return {
        command: 'list-consumers',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (listForgeStdApiSelected) {
      return {
        command: 'list-forge-std-api',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (pathStatusPath !== undefined) {
      return {
        command: 'path-status',
        path: pathStatusPath,
        show: pathStatusShow,
        json: pathStatusJson,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (listVendored !== undefined) {
      return {
        command: 'list-vendored',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...listVendored,
      };
    }
    if (listPathFieldsSelected) {
      return {
        command: 'list-path-fields',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (listLockfilesSelected !== undefined) {
      return {
        command: 'list-lockfiles',
        downloaded: listLockfilesSelected.downloaded,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (listPackagesSelected) {
      return {
        command: 'list-packages',
        discovered: listDiscoveredPackages,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (scaffoldOptions !== undefined) {
      return {
        command: 'scaffold',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
        ...scaffoldOptions,
      };
    }
    if (publishOrderSelected) {
      return {
        command: 'publish-order',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (publishRehearse !== undefined) {
      return {
        command: 'publish-rehearse',
        ...publishRehearse,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (publishCheck !== undefined) {
      return {
        command: 'publish-check',
        ...publishCheck,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (distributionGuardsSelected) {
      return {
        command: 'check-distribution-guards',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (destinationRequest !== undefined) {
      return {
        command: 'check-distribution-destination',
        ...destinationRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (gitSyncRequest !== undefined) {
      return {
        command: 'check-distribution-git-sync',
        ...gitSyncRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (importRequest !== undefined) {
      return {
        command: 'mirror-import',
        ...importRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (mirrorRequest !== undefined) {
      return {
        command: 'mirror',
        ...mirrorRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (consumerTestRequest !== undefined) {
      return {
        command: 'consumer-test',
        ...consumerTestRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (npmEqualsGitRequest !== undefined) {
      return {
        command: 'check-distribution-npm-equals-git',
        ...npmEqualsGitRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (canPublishRequest !== undefined) {
      return {
        command: 'distribution-can-publish',
        ...canPublishRequest,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (publishPack !== undefined) {
      return {
        command: 'publish-pack',
        ...publishPack,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (publishRender !== undefined) {
      return {
        command: 'publish-render',
        ...publishRender,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (versionApply !== undefined) {
      return {
        command: 'version-apply',
        dryRun: versionApply.dryRun,
        checkNpmjs: versionApply.checkNpmjs,
        allowDowngrade: versionApply.allowDowngrade,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (versionCheckSelected) {
      return {
        command: 'version-check',
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (listVersions !== undefined) {
      return {
        command: 'version-list',
        checkNpmjs: listVersions.checkNpmjs,
        json: listVersions.json,
        places: listVersions.places,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (versionReleases !== undefined) {
      return {
        command: 'version-releases',
        key: versionReleases.key,
        json: versionReleases.json,
        workspaceRoot,
        manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
        verbosity: options.verbose,
        sortPackageJson: false,
      };
    }
    if (selected === undefined) throw new Error('unreachable');
    return {
      command: selected,
      workspaceRoot,
      manifestFile: resolve(workspaceRoot, 'npm-manifest.json'),
      verbosity: options.verbose,
      sortPackageJson,
    };
  };

  return { program, result };
}

export function parseCliOptions(
  argv: readonly string[],
  ran: { commandPath?: string } = {},
  plugins: readonly RepoRulesPlugin[] = getCachedWorkspacePlugins(),
): CliOptions {
  const { program, result } = buildCliProgram(ran, plugins);
  program.parse([...argv], { from: 'user' });
  return result();
}

type RawRegOptions = {
  readonly section?: string | undefined;
  readonly exists: boolean;
  readonly sections: boolean;
  readonly kinds: boolean;
  readonly list?: string | true | undefined;
  readonly kind?: string | undefined;
  readonly severity?: string | undefined;
};

type RegCommandInputSource = {
  readonly id: string | undefined;
  readonly options: RawRegOptions;
};

/**
 * Turns the arguments of `reg` into one query: `--list` takes no ID, every other form needs one.
 */
function regCommandInput(input: RegCommandInputSource): RegCommandInput {
  const { id, options } = input;

  if (options.kinds) {
    if (
      id !== undefined ||
      options.section !== undefined ||
      options.exists ||
      options.sections ||
      options.list !== undefined ||
      options.kind !== undefined ||
      options.severity !== undefined
    ) {
      throw new Error('reg --kinds takes no ID and no other options.');
    }
    return { mode: 'kinds' };
  }

  if (options.list !== undefined) {
    if (id !== undefined || options.section !== undefined || options.exists || options.sections) {
      throw new Error('reg --list takes no ID, no --section, no --sections and no --exists.');
    }
    return {
      mode: 'list',
      head: options.list === true ? undefined : options.list,
      kind: options.kind,
      severity: options.severity === undefined ? undefined : parseIssueSeverities(options.severity),
    };
  }

  if (options.kind !== undefined) throw new Error('reg --kind requires --list.');
  if (options.severity !== undefined) throw new Error('reg --severity requires --list.');

  if (id === undefined) throw new Error('reg needs an ID, such as TOPOD-02, or --list.');

  if (options.sections) {
    if (options.section !== undefined || options.exists) {
      throw new Error('reg --sections takes no --section and no --exists.');
    }
    return {
      mode: 'sections',
      id,
    };
  }

  return {
    mode: options.exists ? 'exists' : 'show',
    id,
    section: options.section,
  };
}

// Commander hands option values over as strings; the two retry knobs must be whole non-negative numbers.
function positiveInteger(value: string, flag: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`${flag} expects a non-negative integer, got '${value}'`);
  return Number(value);
}

function parseIssueSeverities(value: string): readonly IssueSeverity[] {
  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) throw new Error(`--severity expects one of ${ISSUE_SEVERITIES.join(', ')}`);
  for (const part of parts) {
    if (!(ISSUE_SEVERITIES as readonly string[]).includes(part)) {
      throw new Error(`--severity expects one of ${ISSUE_SEVERITIES.join(', ')}, got '${part}'`);
    }
  }
  return parts as IssueSeverity[];
}
