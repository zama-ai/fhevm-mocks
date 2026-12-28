import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';

import { regKinds, regLookup } from '../base/reg.ts';

import { buildCliProgram, commandNames } from '../cli-options.ts';
import {
  COMMAND_METADATA,
  type CommandMetadata,
  type DocumentedCommand,
  EXIT_CHECK,
  MAX_SUMMARY_LENGTH,
  collectDocumentedCommands,
  commandRules,
  maxEffects,
  mergePluginCommandMetadata,
  metadataViolations,
} from '../command-metadata.ts';
import { allCommandDescriptors } from '../commands/commands.ts';
import { buildTestEngineProgram, TEST_ENGINE_COMMAND } from '../commands/test-engine.ts';
import { ENFORCED_RULES, mergePluginEnforcedRules } from '../enforced-rules.ts';
import { getCachedWorkspacePlugins } from '../plugins/config.ts';

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const CORE_RULES_ROOT = fileURLToPath(new URL('../../rules', import.meta.url));
const RULES_ROOTS: readonly string[] = [
  fileURLToPath(new URL('../../../rules', import.meta.url)),
  CORE_RULES_ROOT,
].filter((root) => existsSync(root));
const KINDS_ROOT = fileURLToPath(new URL('../../skills', import.meta.url));

/** Kind-agnostic regex built dynamically from discovered `reg-<kind>/KIND.json` letters (e.g. VERSD-01, NR-42a.1). */
const KIND_LETTERS = regKinds({ kindsRoot: KINDS_ROOT })
  .map((info) => info.letter)
  .join('');
const REG_ID_IN_HELP = new RegExp(`\\b(?:[A-Z]+)?[${KIND_LETTERS}]-\\d{2,}[a-z]?(?:\\.\\d+)?\\b`, 'g');
/** Matches unresolvable external document references that do not exist in `reg`. */
const DEAD_DOC_REF_IN_HELP = /\bMODEL\s+\d+(?:\.\d+)?\b/g;

/** Collects root, pure groups, runnable groups, and leaf commands so root/group `--help` is scanned too. */
function collectAllHelpNodes(root: Command, prefix: readonly string[] = []): readonly DocumentedCommand[] {
  const nodes: DocumentedCommand[] = [{ path: prefix.length === 0 ? root.name() : prefix.join(' '), command: root }];
  const visit = (group: Command, path: readonly string[]): void => {
    for (const child of group.commands) {
      if (child.name() === 'help') continue;
      const childPath = [...path, child.name()];
      nodes.push({ path: childPath.join(' '), command: child });
      if (child.commands.length > 0) visit(child, childPath);
    }
  };
  visit(root, prefix);
  return nodes;
}

/** Returns violations for any dead `reg` ID or unresolvable doc reference in rendered `--help` or `metadata.terms`. */
export function helpReferenceViolations(
  commands: readonly DocumentedCommand[],
  metadata: Readonly<Record<string, CommandMetadata>>,
  exists: (id: string) => boolean,
): readonly string[] {
  const violations: string[] = [];
  for (const { path, command } of commands) {
    const chunks: string[] = [];
    command.configureOutput({ writeOut: (s) => chunks.push(s), writeErr: () => {} });
    command.outputHelp();
    const rendered = `${command.summary()}\n${chunks.join('')}`;

    for (const match of rendered.matchAll(DEAD_DOC_REF_IN_HELP)) {
      violations.push(`${path}: unresolvable doc reference '${match[0]}' in --help`);
    }

    const seen = new Set<string>();
    for (const match of rendered.matchAll(REG_ID_IN_HELP)) {
      const id = match[0];
      if (seen.has(id)) continue;
      seen.add(id);
      if (!exists(id)) {
        violations.push(`${path}: cited reg ID '${id}' in --help does not exist`);
      }
    }

    for (const term of metadata[path]?.terms ?? []) {
      if (!exists(term)) {
        violations.push(`${path}: COMMAND_METADATA.terms ID '${term}' does not exist`);
      }
    }
  }
  return violations;
}

/** Returns all `--help` contract violations across the given documented commands. */
export function helpContractViolations(commands: readonly DocumentedCommand[]): readonly string[] {
  const violations: string[] = [];

  for (const { path, command } of commands) {
    const summary = command.summary().trim();
    if (summary.length === 0) {
      violations.push(`${path}: missing .summary()`);
    } else if (summary.length > MAX_SUMMARY_LENGTH) {
      violations.push(`${path}: .summary() exceeds ${MAX_SUMMARY_LENGTH} chars (${summary.length})`);
    }

    if (command.description().trim().length === 0) {
      violations.push(`${path}: missing .description()`);
    }

    for (const arg of command.registeredArguments) {
      if (arg.description.trim().length === 0) {
        violations.push(`${path}: positional argument '${arg.name()}' has no description`);
      }
    }

    for (const option of command.options) {
      if (option.description.trim().length === 0) {
        violations.push(`${path}: option '${option.flags}' has no description`);
      }
    }
  }

  return violations;
}

export function assertHelpContract(commands: readonly DocumentedCommand[]): void {
  const violations = helpContractViolations(commands);
  assert.equal(
    violations.length,
    0,
    `CLI --help contract violations (${violations.length}):\n${violations.map((v) => `  - ${v}`).join('\n')}`,
  );
}

describe('CLI --help contract (synthetic mutants)', () => {
  function validProgram(): Command {
    const root = new Command('tool');
    root
      .command('ping')
      .summary('Check whether a target responds.')
      .description('Send a single probe to the target and print its status.')
      .argument('<target>', 'target identifier from list-targets')
      .option('--timeout <ms>', 'timeout in milliseconds', '1000')
      .action(() => {});
    return root;
  }

  it('passes on a fully documented synthetic command tree', () => {
    const commands = collectDocumentedCommands(validProgram());
    assert.deepEqual(helpContractViolations(commands), []);
  });

  it('catches a missing .summary()', () => {
    const root = new Command('tool');
    root
      .command('ping')
      .description('Send a probe.')
      .action(() => {});
    const violations = helpContractViolations(collectDocumentedCommands(root));
    assert.ok(violations.some((v) => v.includes('ping: missing .summary()')));
  });

  it('catches a .summary() exceeding MAX_SUMMARY_LENGTH', () => {
    const root = new Command('tool');
    root
      .command('ping')
      .summary('x'.repeat(MAX_SUMMARY_LENGTH + 1))
      .description('Send a probe.')
      .action(() => {});
    const violations = helpContractViolations(collectDocumentedCommands(root));
    assert.ok(violations.some((v) => v.includes(`exceeds ${MAX_SUMMARY_LENGTH} chars`)));
  });

  it('catches a missing .description()', () => {
    const root = new Command('tool');
    root
      .command('ping')
      .summary('Send a probe.')
      .action(() => {});
    const violations = helpContractViolations(collectDocumentedCommands(root));
    assert.ok(violations.some((v) => v.includes('ping: missing .description()')));
  });

  it('catches an undescribed positional argument', () => {
    const root = new Command('tool');
    root
      .command('ping <target>')
      .summary('Send a probe.')
      .description('Send a probe.')
      .action(() => {});
    const commands = collectDocumentedCommands(root);
    const violations = helpContractViolations(commands);
    assert.ok(violations.some((v) => v.includes("positional argument 'target' has no description")));
    assert.throws(() => assertHelpContract(commands), /CLI --help contract violations/);
  });

  it('catches an undescribed option', () => {
    const root = new Command('tool');
    root
      .command('ping')
      .summary('Send a probe.')
      .description('Send a probe.')
      .option('--fast')
      .action(() => {});
    const violations = helpContractViolations(collectDocumentedCommands(root));
    assert.ok(violations.some((v) => v.includes("option '--fast' has no description")));
  });

  it('includes runnable groups (such as check --rule) alongside their leaf subcommands', () => {
    const root = new Command('tool');
    const check = root
      .command('check')
      .summary('Run one rule by ID.')
      .description('Run one rule by ID.')
      .option('--rule <id>', 'rule ID to check')
      .action(() => {});
    check
      .command('names')
      .summary('Check package names.')
      .description('Check package names.')
      .action(() => {});

    const paths = collectDocumentedCommands(root).map((entry) => entry.path);
    assert.deepEqual(paths, ['check', 'check names']);
  });
});

describe('CLI command metadata contract (synthetic mutants)', () => {
  const sampleCommand = (): readonly DocumentedCommand[] => {
    const root = new Command('tool');
    const check = root.command('check');
    check
      .command('names')
      .summary('Check names.')
      .description('Check names.')
      .action(() => {});
    return collectDocumentedCommands(root);
  };

  it('catches a missing metadata entry', () => {
    const violations = metadataViolations(sampleCommand(), {});
    assert.ok(violations.some((v) => v.includes('check names: missing entry in COMMAND_METADATA')));
  });

  it('catches a stale metadata key naming no documented command', () => {
    const metadata: Record<string, CommandMetadata> = {
      'check names': { owner: 'core', effects: { writes: 'none', network: false }, exitCodes: EXIT_CHECK },
      'check ghost': { owner: 'core', effects: { writes: 'none', network: false }, exitCodes: EXIT_CHECK },
    };
    const violations = metadataViolations(sampleCommand(), metadata);
    assert.ok(violations.some((v) => v.includes("COMMAND_METADATA['check ghost']: names no documented command")));
  });

  it('catches a check command declaring writes !== none', () => {
    const metadata: Record<string, CommandMetadata> = {
      'check names': { owner: 'core', effects: { writes: 'local', network: false }, exitCodes: EXIT_CHECK },
    };
    const violations = metadataViolations(sampleCommand(), metadata);
    assert.ok(violations.some((v) => v.includes("must declare effects.writes === 'none'")));
  });

  it('catches a repo-plugin command without pluginHandler', () => {
    const metadata: Record<string, CommandMetadata> = {
      'check names': { owner: 'repo-plugin', effects: { writes: 'none', network: false }, exitCodes: EXIT_CHECK },
    };
    const violations = metadataViolations(sampleCommand(), metadata);
    assert.ok(violations.some((v) => v.includes("owner 'repo-plugin' requires a non-empty pluginHandler")));
  });

  it('catches a flagOverrides key naming no option on the command', () => {
    const metadata: Record<string, CommandMetadata> = {
      'check names': {
        owner: 'core',
        effects: { writes: 'none', network: false, flagOverrides: { '--ghost': { network: true } } },
        exitCodes: EXIT_CHECK,
      },
    };
    const violations = metadataViolations(sampleCommand(), metadata);
    assert.ok(violations.some((v) => v.includes("effects.flagOverrides['--ghost'] names no option on this command")));
  });

  it('maxEffects computes worst-case writes and network across base and flagOverrides', () => {
    assert.deepEqual(
      maxEffects({ writes: 'none', network: false, flagOverrides: { '--check-npmjs': { network: true } } }),
      { writes: 'none', network: true },
    );
    assert.deepEqual(
      maxEffects({
        writes: 'local',
        network: true,
        flagOverrides: { '--check': { writes: 'none' }, '--local': { network: false } },
      }),
      { writes: 'local', network: true },
    );
    assert.deepEqual(
      maxEffects({ writes: 'local', network: false, flagOverrides: { '--push': { writes: 'remote' } } }),
      { writes: 'remote', network: false },
    );
  });

  it('catches dead reg IDs, dead letter-suffixed sub-rules, and unresolvable MODEL references in --help and metadata.terms', () => {
    const root = new Command('tool');
    root
      .command('bad')
      .summary('Uses ZZZD-99 and NR-42a.99.')
      .description('See MODEL 10.4 for details (UTF-8 is ignored).')
      .action(() => {});
    const cmds = collectDocumentedCommands(root);
    const meta: Record<string, CommandMetadata> = {
      bad: { owner: 'core', effects: { writes: 'none', network: false }, exitCodes: EXIT_CHECK, terms: ['NOPE-01'] },
    };
    const violations = helpReferenceViolations(cmds, meta, (id) => id === 'NR-42a');
    assert.ok(violations.some((v) => v.includes("unresolvable doc reference 'MODEL 10.4'")));
    assert.ok(violations.some((v) => v.includes("cited reg ID 'ZZZD-99'")));
    assert.ok(violations.some((v) => v.includes("cited reg ID 'NR-42a.99'")));
    assert.ok(violations.some((v) => v.includes("COMMAND_METADATA.terms ID 'NOPE-01'")));
    assert.ok(
      !violations.some((v) => v.includes('UTF-8')),
      '1-digit non-reg tokens like UTF-8 must not false-positive',
    );
  });
});

describe('CLI --help contract (live fhevm-npm + test-engine trees)', () => {
  const plugins = getCachedWorkspacePlugins(WORKSPACE_ROOT);
  const allCommands = [
    ...collectDocumentedCommands(buildCliProgram({}, plugins).program),
    ...collectDocumentedCommands(buildTestEngineProgram(), [TEST_ENGINE_COMMAND]),
  ];

  it('collects check --rule and all test-engine subcommands', () => {
    const paths = new Set(allCommands.map((entry) => entry.path));
    assert.ok(paths.has('check'), 'expected runnable group "check" (check --rule)');
    assert.ok(paths.has('check distribution exists'), 'expected leaf "check distribution exists"');
    for (const sub of ['validate', 'list', 'lanes', 'shards', 'run', 'duplicates', 'check-report', 'ps', 'kill']) {
      assert.ok(paths.has(`test-engine ${sub}`), `expected "test-engine ${sub}"`);
    }
    assert.ok(!paths.has('test-engine help'), 'implicit help command must not be collected');
  });

  it('every documented command satisfies the --help contract', () => {
    assertHelpContract(allCommands);
  });

  it('every documented command has valid, bidirectionally matched metadata', () => {
    const violations = metadataViolations(allCommands, mergePluginCommandMetadata(plugins));
    assert.equal(
      violations.length,
      0,
      `CLI metadata contract violations (${violations.length}):\n${violations.map((v) => `  - ${v}`).join('\n')}`,
    );
  });

  it('pure core tree (zero plugins) satisfies --help and core COMMAND_METADATA with zero repo-plugin commands', () => {
    const coreCommands = [
      ...collectDocumentedCommands(buildCliProgram({}, []).program),
      ...collectDocumentedCommands(buildTestEngineProgram(), [TEST_ENGINE_COMMAND]),
    ];
    assertHelpContract(coreCommands);
    const violations = metadataViolations(coreCommands, COMMAND_METADATA);
    assert.deepEqual(violations, []);
    const corePaths = new Set(coreCommands.map((entry) => entry.path));
    for (const hostPath of ['check cleartext-config', 'generate cleartext-config', 'check deployments']) {
      assert.ok(!corePaths.has(hostPath), `core CLI tree must not contain host command '${hostPath}'`);
    }
    const hostExampleLeak = /\.\/(?:foundry|hardhat)\/|zama-ai\/|cleartext-config\.json|\bfhevm-mocks\b/;
    for (const { path, command } of coreCommands) {
      const chunks: string[] = [];
      command.configureOutput({ writeOut: (s) => chunks.push(s), writeErr: () => {} });
      command.outputHelp();
      const rendered = chunks.join('').replaceAll(WORKSPACE_ROOT, '<workspace-root>');
      for (const text of [command.summary(), rendered]) {
        assert.doesNotMatch(
          text,
          hostExampleLeak,
          `core command '${path}' help text must not leak host-repo examples: ${text}`,
        );
      }
    }
    for (const [path, entry] of Object.entries(COMMAND_METADATA)) {
      for (const term of entry.terms ?? []) {
        assert.ok(
          regLookup({ id: term, rulesRoot: [CORE_RULES_ROOT], kindsRoot: KINDS_ROOT }).found,
          `core COMMAND_METADATA['${path}'].terms ID '${term}' must resolve inside core fhevm-npm/rules/`,
        );
      }
    }
  });

  it('every documented command renders its Effects and Exit codes blocks in --help output', () => {
    for (const { path, command } of allCommands) {
      const chunks: string[] = [];
      command.configureOutput({ writeOut: (s) => chunks.push(s), writeErr: () => {} });
      command.outputHelp();
      const rendered = chunks.join('').replaceAll(WORKSPACE_ROOT, '<workspace-root>');
      assert.equal(
        (rendered.match(/^Effects:/gm) ?? []).length,
        1,
        `${path}: --help output must render "Effects:" exactly once`,
      );
      assert.ok(rendered.includes('Exit codes:'), `${path}: --help output is missing "Exit codes:" section`);
    }
  });

  it('every reg ID cited in root/group/leaf --help or COMMAND_METADATA.terms exists, and zero dead MODEL refs appear', () => {
    const mergedMetadata = mergePluginCommandMetadata(plugins);
    const allNodes = [
      ...collectAllHelpNodes(buildCliProgram({}, plugins).program),
      ...collectAllHelpNodes(buildTestEngineProgram(), [TEST_ENGINE_COMMAND]),
    ];
    const violations = helpReferenceViolations(
      allNodes,
      mergedMetadata,
      (id) => regLookup({ id, rulesRoot: RULES_ROOTS, kindsRoot: KINDS_ROOT }).found,
    );
    assert.equal(
      violations.length,
      0,
      `CLI --help reference violations (${violations.length}):\n${violations.map((v) => `  - ${v}`).join('\n')}`,
    );
  });

  it('commandRules returns enforced rules and REQUIRED_OPTIONS conditions', () => {
    assert.deepEqual(commandRules('check distribution exists'), [{ ruleId: 'DISTR-08' }]);
    const syncVendoredRules = commandRules('sync vendored');
    const nr42a = syncVendoredRules.find((entry) => entry.ruleId === 'NR-42a');
    assert.ok(nr42a !== undefined, 'expected NR-42a on sync vendored');
    assert.deepEqual(nr42a.requiredOptions, { given: ['check'], absent: ['digest'] });
    assert.deepEqual(commandRules('list-packages'), []);
  });

  it('commands catalog independently covers all ENFORCED_RULES keys, commandNames, and test-engine subcommands', () => {
    const catalogPaths = new Set(allCommandDescriptors().map((d) => d.path));
    for (const key of Object.keys(ENFORCED_RULES)) {
      assert.ok(catalogPaths.has(key), `ENFORCED_RULES key '${key}' is missing from commands catalog`);
    }
    for (const key of Object.keys(mergePluginEnforcedRules(plugins))) {
      assert.ok(catalogPaths.has(key), `merged ENFORCED_RULES key '${key}' is missing from commands catalog`);
    }
    for (const name of commandNames) {
      assert.ok(
        catalogPaths.has(`check ${name}`),
        `commandNames entry 'check ${name}' is missing from commands catalog`,
      );
    }
    for (const sub of ['validate', 'list', 'lanes', 'shards', 'run', 'duplicates', 'check-report', 'ps', 'kill']) {
      assert.ok(catalogPaths.has(`test-engine ${sub}`), `'test-engine ${sub}' is missing from commands catalog`);
    }
  });
});
