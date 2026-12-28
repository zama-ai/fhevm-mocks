import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { Command } from 'commander';

import { buildCliProgram, commandNames } from '../cli-options.ts';
import {
  COMMAND_METADATA,
  type CommandMetadata,
  type DocumentedCommand,
  EXIT_CHECK,
  MAX_SUMMARY_LENGTH,
  collectDocumentedCommands,
  commandRules,
  mergePluginCommandMetadata,
  metadataViolations,
} from '../command-metadata.ts';
import { allCommandDescriptors } from '../commands/commands.ts';
import { buildTestEngineProgram, TEST_ENGINE_COMMAND } from '../commands/test-engine.ts';
import { ENFORCED_RULES, mergePluginEnforcedRules } from '../enforced-rules.ts';
import { getCachedWorkspacePlugins } from '../plugins/config.ts';

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');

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
  });

  it('every documented command renders its Exit codes block in --help output', () => {
    for (const { path, command } of allCommands) {
      const chunks: string[] = [];
      command.configureOutput({ writeOut: (s) => chunks.push(s), writeErr: () => {} });
      command.outputHelp();
      const rendered = chunks.join('').replaceAll(WORKSPACE_ROOT, '<workspace-root>');
      assert.ok(rendered.includes('Exit codes:'), `${path}: --help output is missing "Exit codes:" section`);
    }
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
