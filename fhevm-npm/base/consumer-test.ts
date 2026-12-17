// `consumer-test <key> --from <repository or folder> --commit <sha>` (MODEL 10.4): one commit of a Git destination,
// installed and used as its README tells a user, in an empty temporary folder outside every workspace. What differs
// between payloads is the entry's `git.content.kind`, never a branch of code for one payload:
//   - `tree`: the payload is installed with Foundry's own tools, never npm: scripts/forge-consumer-test.sh, which runs
//     the README quickstart and builds every shipped file;
//   - `rendered`: the commit is cloned into an empty folder and run as its README says: `npm install` (through
//     safe-chain, as in the workflows), `npx hardhat compile`, `npx hardhat test`.
// Read-only: a clone, an install into the temporary folder, never a push.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NpmManifest } from '../manifest.ts';

export type ConsumerTestInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly key: string;
  /** `owner/name` on GitHub, a git URL, or a local folder holding a git repository. */
  readonly from: string;
  /** The full 40-hex commit to test. */
  readonly commit: string;
  /** Options passed on to the `tree` runner (`--backfill <tag>`). */
  readonly backfill?: string;
  readonly keep?: boolean;
};

/** 0: the consumer test passed; 1: it failed; 2: not decided (out of scope, no safe-chain, a clone that failed). */
export type ConsumerTestResult = { readonly exitCode: 0 | 1 | 2; readonly lines: readonly string[] };

export type CommandRun = {
  readonly status: number | null;
  readonly output: string;
};

/** The processes, injected so that the offline suite runs none. */
export type ConsumerTestRunner = {
  readonly run: (
    command: string,
    args: readonly string[],
    options: { readonly cwd: string; readonly env?: NodeJS.ProcessEnv },
  ) => CommandRun;
  readonly onPath: (command: string) => boolean;
  readonly tempDir: () => string;
  readonly remove: (directory: string) => void;
};

/** A clone or a fetch without any credential: the destination must be readable by a user. */
const ANONYMOUS_GIT_ENV: NodeJS.ProcessEnv = {
  GIT_TERMINAL_PROMPT: '0',
  GIT_ASKPASS: 'echo',
  GCM_INTERACTIVE: 'never',
};

export const PROCESS_RUNNER: ConsumerTestRunner = {
  run(command, args, options) {
    const result = spawnSync(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });
    if (result.error !== undefined) return { status: null, output: result.error.message };
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  },
  onPath(command) {
    return spawnSync('sh', ['-c', `command -v ${command}`], { stdio: 'ignore' }).status === 0;
  },
  tempDir: () => mkdtempSync(join(tmpdir(), 'fhevm-consumer-test-')),
  remove: (directory) => rmSync(directory, { recursive: true, force: true }),
};

const FULL_SHA = /^[0-9a-f]{40}$/;

/** Where to clone `from`: `owner/name` is GitHub; a URL or a folder as given. */
export function cloneSource(from: string): string {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(from) && !from.startsWith('.') ? `https://github.com/${from}` : from;
}

function normalizeKey(key: string): string {
  return key.startsWith('./') ? key : `./${key.replace(/^\/+/, '')}`;
}

export function consumerTest(
  input: ConsumerTestInput,
  runner: ConsumerTestRunner = PROCESS_RUNNER,
): ConsumerTestResult {
  const key = normalizeKey(input.key);
  const git = input.manifest.packages[key]?.distribution?.git;
  if (git === undefined) {
    return { exitCode: 2, lines: [`${key} has no git destination: consumer-test tests a commit of one`] };
  }
  if (!FULL_SHA.test(input.commit)) {
    return { exitCode: 2, lines: [`--commit must be a full 40-hex commit, not '${input.commit}': a ref moves`] };
  }
  return git.content.kind === 'tree' ? treeConsumerTest(input, runner) : renderedConsumerTest(input, key, runner);
}

/** `tree`: Foundry's install of the commit, through forge-consumer-test.sh; no npm. */
function treeConsumerTest(input: ConsumerTestInput, runner: ConsumerTestRunner): ConsumerTestResult {
  if (!runner.onPath('forge')) return { exitCode: 2, lines: ['forge is not on PATH: install Foundry first'] };
  const args = [input.from, input.commit, ...(input.backfill === undefined ? [] : ['--backfill', input.backfill])];
  const script = join(input.workspaceRoot, 'scripts', 'forge-consumer-test.sh');
  const result = runner.run(script, [...args, ...(input.keep === true ? ['--keep'] : [])], {
    cwd: input.workspaceRoot,
    // The consumer test never sees a token, as in forge-mirror.sh.
    env: { FHEVM_MIRROR_TOKEN: '', GH_TOKEN: '', GITHUB_TOKEN: '' },
  });
  const lines = [`$ scripts/forge-consumer-test.sh ${args.join(' ')}`, ...result.output.trimEnd().split('\n')];
  if (result.status === 0)
    return { exitCode: 0, lines: [...lines, `✅ consumer test of ${input.commit} from ${input.from}`] };
  return { exitCode: 1, lines: [...lines, `🛑 the consumer test failed on ${input.commit} from ${input.from}`] };
}

/** `rendered`: clone into an empty folder, then the README's commands, the install through safe-chain. */
function renderedConsumerTest(input: ConsumerTestInput, key: string, runner: ConsumerTestRunner): ConsumerTestResult {
  if (!runner.onPath('safe-chain')) {
    return {
      exitCode: 2,
      lines: [
        'safe-chain is not on PATH: the consumer test installs from npm only through it, as the workflows do. ' +
          'Install it (https://github.com/AikidoSec/safe-chain), then run again.',
      ],
    };
  }
  const directory = runner.tempDir();
  const project = join(directory, 'project');
  const lines: string[] = [`consumer test of ${key} at ${input.commit} from ${input.from}, in ${project}`];
  const step = (
    label: string,
    command: string,
    args: readonly string[],
    cwd: string,
    env?: NodeJS.ProcessEnv,
  ): CommandRun => {
    lines.push(`$ ${label}`);
    const result = runner.run(command, args, { cwd, ...(env === undefined ? {} : { env }) });
    const output = result.output.trimEnd();
    if (output !== '') lines.push(...output.split('\n').map((line) => `  ${line}`));
    return result;
  };
  try {
    const source = cloneSource(input.from);
    // A clone and a checkout are reads: a failure there says nothing about the commit, so it is not decided.
    for (const [label, args, cwd] of [
      [`git clone ${source}`, ['clone', '-q', '--no-checkout', source, project], directory],
      [`git checkout ${input.commit}`, ['-c', 'advice.detachedHead=false', 'checkout', '-q', input.commit], project],
    ] as const) {
      if (step(label, 'git', args, cwd, ANONYMOUS_GIT_ENV).status !== 0) {
        return { exitCode: 2, lines: [...lines, `⚠️  not decided: ${label} failed`] };
      }
    }
    for (const [label, command, args] of [
      ['safe-chain npm install', 'safe-chain', ['npm', 'install', '--no-audit', '--no-fund']],
      ['npx hardhat compile', 'npx', ['--no-install', 'hardhat', 'compile']],
      ['npx hardhat test', 'npx', ['--no-install', 'hardhat', 'test']],
    ] as const) {
      if (step(label, command, args, project).status !== 0) {
        return { exitCode: 1, lines: [...lines, `🛑 ${label} failed on ${input.commit} from ${input.from}`] };
      }
    }
    return { exitCode: 0, lines: [...lines, `✅ consumer test of ${input.commit} from ${input.from}`] };
  } finally {
    if (input.keep === true) lines.push(`kept: ${project}`);
    else runner.remove(directory);
  }
}
