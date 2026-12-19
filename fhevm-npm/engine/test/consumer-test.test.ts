import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { type ConsumerTestRunner, cloneSource, consumerTest } from '../base/consumer-test.ts';
import { loadNpmManifest } from '../manifest.ts';

// consumer-test (MODEL 10.4): the runner by git.content.kind, never by payload. The offline suite runs no process:
// the runner records each command and answers as the test says.

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
const FORGE = './foundry/forge-fhevm-std/pkg';
const TEMPLATE = './hardhat/v3/fhevm-hardhat-template/pkg';
const SHA = 'a'.repeat(40);

type Call = { readonly command: string; readonly args: readonly string[]; readonly env?: NodeJS.ProcessEnv };

function recorder(options: { onPath?: readonly string[]; fails?: string } = {}): {
  readonly runner: ConsumerTestRunner;
  readonly calls: Call[];
  readonly removed: string[];
} {
  const calls: Call[] = [];
  const removed: string[] = [];
  const onPath = new Set(options.onPath ?? ['forge', 'safe-chain']);
  return {
    calls,
    removed,
    runner: {
      run: (command, args, { env }) => {
        calls.push({ command, args, ...(env === undefined ? {} : { env }) });
        const line = [command, ...args].join(' ');
        return { status: options.fails !== undefined && line.includes(options.fails) ? 1 : 0, output: '' };
      },
      onPath: (command) => onPath.has(command),
      tempDir: () => '/tmp/consumer',
      remove: (directory) => removed.push(directory),
    },
  };
}

const input = (key: string, from: string) => ({
  workspaceRoot: WORKSPACE_ROOT,
  manifest: MANIFEST,
  key,
  from,
  commit: SHA,
});

test('rendered (the template): clone, checkout, safe-chain npm install, hardhat compile and test, in a temp folder', () => {
  const { runner, calls, removed } = recorder();
  const result = consumerTest(input(TEMPLATE, 'zama-ai/fhevm-hardhat-template'), runner);
  assert.equal(result.exitCode, 0, result.lines.join('\n'));
  assert.deepEqual(
    calls.map((call) => [call.command, ...call.args].join(' ')),
    [
      'git clone -q --no-checkout https://github.com/zama-ai/fhevm-hardhat-template /tmp/consumer/project',
      `git -c advice.detachedHead=false checkout -q ${SHA}`,
      'safe-chain npm install --no-audit --no-fund',
      'npx --no-install hardhat compile',
      'npx --no-install hardhat test',
    ],
  );
  assert.equal(calls[0]?.env?.GIT_TERMINAL_PROMPT, '0');
  assert.deepEqual(removed, ['/tmp/consumer']);
});

test('rendered: no safe-chain on PATH is not decided, and nothing runs; a failing test is a failure', () => {
  const none = recorder({ onPath: ['forge'] });
  const refused = consumerTest(input(TEMPLATE, 'zama-ai/fhevm-hardhat-template'), none.runner);
  assert.equal(refused.exitCode, 2);
  assert.deepEqual(none.calls, []);
  const failing = recorder({ fails: 'hardhat test' });
  assert.equal(consumerTest(input(TEMPLATE, 'zama-ai/fhevm-hardhat-template'), failing.runner).exitCode, 1);
  const unreadable = recorder({ fails: 'git clone' });
  assert.equal(consumerTest(input(TEMPLATE, 'zama-ai/fhevm-hardhat-template'), unreadable.runner).exitCode, 2);
});

test('tree (forge-fhevm-std): forge-consumer-test.sh with the repository and the commit, with no token', () => {
  const { runner, calls } = recorder();
  const result = consumerTest({ ...input(FORGE, 'zama-ai/fhevm-forge'), backfill: 'v0.13.0' }, runner);
  assert.equal(result.exitCode, 0, result.lines.join('\n'));
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.command, join(WORKSPACE_ROOT, 'scripts', 'forge-consumer-test.sh'));
  assert.deepEqual(calls[0]?.args, ['zama-ai/fhevm-forge', SHA, '--backfill', 'v0.13.0']);
  assert.equal(calls[0]?.env?.FHEVM_MIRROR_TOKEN, '');
  assert.equal(
    consumerTest(input(FORGE, 'zama-ai/fhevm-forge'), recorder({ fails: 'forge-consumer-test' }).runner).exitCode,
    1,
  );
});

test('a key without a git destination, or a commit that is not a full sha, is not decided', () => {
  const { runner, calls } = recorder();
  assert.equal(consumerTest(input('./hardhat/v3/plugin/pkg', 'x/y'), runner).exitCode, 2);
  assert.equal(consumerTest({ ...input(FORGE, 'x/y'), commit: 'main' }, runner).exitCode, 2);
  assert.deepEqual(calls, []);
});

test('--from: owner/name is GitHub; a URL or a folder is cloned as given', () => {
  assert.equal(cloneSource('zama-ai/fhevm-forge'), 'https://github.com/zama-ai/fhevm-forge');
  assert.equal(cloneSource('https://example.com/x.git'), 'https://example.com/x.git');
  assert.equal(cloneSource('/tmp/repo'), '/tmp/repo');
  assert.equal(cloneSource('./repo'), './repo');
});
