import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { parseCliOptions } from '../cli-options.ts';
import { type CommandDescriptor, allCommandDescriptors, commandsResult } from '../commands/commands.ts';

const CLI_ENTRY = join(import.meta.dirname, '..', '..', 'fhevm-npm.ts');

describe('commands introspection CLI', () => {
  it('lists all documented commands in Tier 1 catalog sorted by path', () => {
    const res = commandsResult({ path: [], json: false });
    assert.equal(res.exitCode, 0);
    assert.equal(res.stderr, '');
    const lines = res.stdout.split('\n');
    assert.ok(lines.length >= 90, `expected >= 90 commands, got ${lines.length}`);
    assert.ok(lines.some((line) => line.startsWith('check --rule <id>')));
    assert.ok(lines.some((line) => line.startsWith('check distribution exists [key]')));
    assert.ok(lines.some((line) => line.startsWith('commands [path...]')));
    assert.ok(lines.some((line) => line.startsWith('test-engine run [ids...]')));
  });

  it('filters by --group prefix, --owner, and --search', () => {
    const dist = commandsResult({ path: [], group: 'check distribution', json: false });
    assert.equal(dist.exitCode, 0);
    for (const line of dist.stdout.split('\n')) {
      assert.ok(line.startsWith('check distribution '), `unexpected line: ${line}`);
    }

    const repoPlugins = commandsResult({ path: [], owner: 'repo-plugin', json: true });
    assert.equal(repoPlugins.exitCode, 0);
    const parsedPlugins = JSON.parse(repoPlugins.stdout) as CommandDescriptor[];
    assert.deepEqual(
      parsedPlugins.map((d) => d.path),
      ['check cleartext-config', 'check deployments', 'generate cleartext-config'],
    );

    const soldeer = commandsResult({ path: [], search: 'soldeer', json: true });
    assert.equal(soldeer.exitCode, 0);
    const parsedSoldeer = JSON.parse(soldeer.stdout) as CommandDescriptor[];
    assert.ok(parsedSoldeer.some((d) => d.path === 'check distribution soldeer'));
    assert.ok(parsedSoldeer.some((d) => d.path === 'distribution can-publish'));

    const none = commandsResult({ path: [], search: 'zzz-no-such-command-xyz', json: false });
    assert.equal(none.exitCode, 1);
    assert.ok(none.stderr.includes('no commands matched'));
  });

  it('--rule-check always includes check --rule <ID>, lists ENFORCED_RULES + REQUIRED_OPTIONS, and exits 1 on unknown ID', () => {
    // TOPOR-01 has no key in ENFORCED_RULES (checked via check --rule only).
    const topor01 = commandsResult({ path: [], ruleCheck: 'TOPOR-01', json: false });
    assert.equal(topor01.exitCode, 0);
    assert.ok(topor01.stdout.includes('check --rule TOPOR-01 --root . --json'));

    // DISTR-08 has a dedicated command in ENFORCED_RULES.
    const distr08 = commandsResult({ path: [], ruleCheck: 'DISTR-08', json: true });
    assert.equal(distr08.exitCode, 0);
    const parsed08 = JSON.parse(distr08.stdout) as {
      rule: string;
      canonical: string;
      commands: CommandDescriptor[];
    };
    assert.equal(parsed08.rule, 'DISTR-08');
    assert.equal(parsed08.canonical, 'check --rule DISTR-08 --root . --json');
    assert.ok(parsed08.commands.some((c) => c.path === 'check'));
    assert.ok(parsed08.commands.some((c) => c.path === 'check distribution exists'));

    // NR-42a has REQUIRED_OPTIONS on sync vendored.
    const nr42a = commandsResult({ path: [], ruleCheck: 'NR-42a', json: false });
    assert.equal(nr42a.exitCode, 0);
    assert.ok(nr42a.stdout.includes('sync vendored'));
    assert.ok(nr42a.stdout.includes('--check'));
    assert.ok(nr42a.stdout.includes('no --digest'));

    // Unknown, malformed, sub-rule, or retired rule ID exits 1 with clear guidance.
    const bogus = commandsResult({ path: [], ruleCheck: 'NOTARULE', json: false });
    assert.equal(bogus.exitCode, 1);
    const missing = commandsResult({ path: [], ruleCheck: 'TOPOR-99', json: false });
    assert.equal(missing.exitCode, 1);
    const subRule = commandsResult({ path: [], ruleCheck: 'TOPOR-01.1', json: false });
    assert.equal(subRule.exitCode, 1);
    assert.ok(subRule.stderr.includes('sub-rule ID: pass its rule ID, TOPOR-01'));
    const retired = commandsResult({ path: [], ruleCheck: 'NR-38', json: false });
    assert.equal(retired.exitCode, 1);
    assert.ok(retired.stderr.includes('retired'));
    const definitionId = commandsResult({ path: [], ruleCheck: 'DISTD-15', json: false });
    assert.equal(definitionId.exitCode, 1);
    assert.ok(definitionId.stderr.includes("use 'reg DISTD-15'"));
  });

  it('Tier 2 lookup prints detailed contract for a leaf, runnable group, pure group, and exits 1 on unknown path', () => {
    const leaf = commandsResult({ path: ['check', 'distribution', 'exists'], json: false });
    assert.equal(leaf.exitCode, 0);
    assert.ok(leaf.stdout.includes('Command: check distribution exists [key]'));
    assert.ok(leaf.stdout.includes('Owner: core'));
    assert.ok(leaf.stdout.includes('Effects: writes:none | network:yes'));
    assert.ok(leaf.stdout.includes('Enforces: DISTR-08'));
    assert.ok(leaf.stdout.includes('Arguments:'));
    assert.ok(leaf.stdout.includes('Usage:'));
    assert.ok(leaf.stdout.includes('Exit codes:'));

    const teRun = commandsResult({ path: ['test-engine', 'run'], json: true });
    assert.equal(teRun.exitCode, 0);
    const teDescriptor = JSON.parse(teRun.stdout) as CommandDescriptor;
    assert.equal(teDescriptor.path, 'test-engine run');
    assert.ok(teDescriptor.arguments.some((a) => a.name === 'ids'));

    // Runnable group: `check` prints its own contract plus subcommands.
    const runnableGroup = commandsResult({ path: ['check'], json: false });
    assert.equal(runnableGroup.exitCode, 0);
    assert.ok(runnableGroup.stdout.includes('Command: check --rule <id>'));
    assert.ok(runnableGroup.stdout.includes('Subcommands ('));
    assert.ok(runnableGroup.stdout.includes('check names'));

    // Pure group: `check distribution` prints catalog filtered to its children.
    const pureGroup = commandsResult({ path: ['check', 'distribution'], json: false });
    assert.equal(pureGroup.exitCode, 0);
    assert.ok(pureGroup.stdout.includes('check distribution exists [key]'));
    assert.ok(!pureGroup.stdout.includes('check names'));

    // Unknown path exits 1.
    const unknown = commandsResult({ path: ['no', 'such', 'cmd'], json: false });
    assert.equal(unknown.exitCode, 1);
    assert.ok(unknown.stderr.includes("unknown command or group 'no such cmd'"));

    // Conflicting modes fail fast with exit 1.
    assert.equal(commandsResult({ path: ['check'], owner: 'repo-plugin', json: false }).exitCode, 1);
    assert.equal(commandsResult({ path: ['check'], ruleCheck: 'TOPOR-01', json: false }).exitCode, 1);
    assert.equal(commandsResult({ path: [], group: 'check', ruleCheck: 'TOPOR-01', json: false }).exitCode, 1);

    // Live CLI parsing of `commands check --rule` succeeds and targets `check`; misuse exits 1 (not 2).
    const parsedCheckRule = parseCliOptions(['commands', 'check', '--rule']);
    assert.equal(parsedCheckRule.command, 'commands');
    assert.equal(commandsResult(parsedCheckRule.query).exitCode, 0);

    const parsedCheckRuleWithId = parseCliOptions(['commands', 'check', '--rule', 'TOPOR-01']);
    assert.equal(parsedCheckRuleWithId.command, 'commands');
    const badCheckRule = commandsResult(parsedCheckRuleWithId.query);
    assert.equal(badCheckRule.exitCode, 1);
    assert.ok(badCheckRule.stderr.includes('commands --rule-check TOPOR-01'));

    const parsedBareRule = parseCliOptions(['commands', '--rule']);
    assert.equal(parsedBareRule.command, 'commands');
    assert.equal(commandsResult(parsedBareRule.query).exitCode, 1);
  });

  it('--json output is byte-identical across different cwds and leaks no machine paths (T5)', () => {
    const descriptors = allCommandDescriptors();
    const forbidden = [process.cwd(), tmpdir(), homedir()].filter((p) => p.length > 1);
    for (const d of descriptors) {
      for (const opt of d.options) {
        if (opt.flags.includes('--root')) {
          assert.equal(opt.defaultValue, undefined, `${d.path}: --root defaultValue must be stripped for determinism`);
        }
        if (typeof opt.defaultValue === 'string') {
          for (const pathFragment of forbidden) {
            assert.ok(
              !opt.defaultValue.includes(pathFragment),
              `${d.path} ${opt.flags}: defaultValue '${opt.defaultValue}' leaks machine path '${pathFragment}'`,
            );
          }
        }
      }
    }
    const run1 = spawnSync(process.execPath, [CLI_ENTRY, 'commands', '--json'], {
      cwd: join(import.meta.dirname, '..', '..', '..'),
      encoding: 'utf8',
    });
    const run2 = spawnSync(process.execPath, [CLI_ENTRY, 'commands', '--json'], {
      cwd: tmpdir(),
      encoding: 'utf8',
    });
    assert.equal(run1.status, 0, run1.stderr);
    assert.equal(run2.status, 0, run2.stderr);
    assert.equal(run1.stdout, run2.stdout);
  });
});
