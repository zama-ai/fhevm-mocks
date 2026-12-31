/**
 * The `explorers` stage: publish the source of a deployed stack on the block explorers of its chain.
 *
 * Read-only on chain: it sends no transaction, needs no key, and can be run again at any time. Each explorer is
 * independent of the others, and in `--stage all` a missing verification never fails the run: the stack is complete
 * once `verify` passes, and an explorer outage is not a fact about the stack.
 *
 * What it publishes is never assumed. Every factory call of the creates stage is read from the chain, its salt and
 * init code give the address it created, and the rebuilt artifact whose bytecode starts that code names the source;
 * the rest of the code is the constructor arguments. A contract that no artifact matches is never submitted.
 *
 * The rebuild compiles against a copy of the deployment's `addresses.sol` inside the package
 * (`create2-deploy/.explorers/`, ignored by git), never the one in the out dir: the source paths of a compilation
 * become the file names an explorer publishes, and forge writes them relative to the package root. It builds with
 * the run's generated config (`ctx.forgeArgs`), as every other build of the tool; the submissions use the package's
 * foundry.toml, which resolves to the same settings, because `forge verify-contract` takes no config path.
 */

import type { Ctx, JournalEntry } from './common.ts';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fhevmConfigRemappingPrefix } from '../../internal/configRemapping.ts';
import { CHAINS_CONFIG_PATH, FACTORY, isAnvil, PACKAGE_ROOT, readJournal } from './common.ts';
import { banner, captureOrFail, ensureDir, fail, readJson, run, say, sleep, warn } from './utils.ts';

export type ExplorerKind = 'etherscan' | 'blockscout';

/**
 * One explorer, as create2-deploy.config.json lists it. Etherscan takes no url: its API serves every chain. Blockscout
 * without a url is its central API, which serves a chain by its id and needs a key; with a url, it is one instance's
 * own `/api/`, which needs no key and is much slower, because it limits the rate of calls.
 */
export type ExplorerConfig = {
  readonly kind: ExplorerKind;
  readonly url?: string;
};

/** The variables that hold an explorer's key. Each is read by name below, so the repository's env check sees it. */
export type KeyVariable = 'ETHERSCAN_API_KEY' | 'FHEVM_BLOCKSCOUT_API_KEY';

/** One explorer, resolved for one chain: everything the stage needs to know about it, decided once. */
export type Explorer = {
  readonly kind: ExplorerKind;
  /** How the stage names it in what it prints. */
  readonly label: string;
  /** forge's `--verifier-url`, or null when forge knows the endpoint. */
  readonly verifierUrl: string | null;
  /** The variable that holds its key, or null when it needs none. */
  readonly keyVariable: KeyVariable | null;
  /** Where to ask whether the source of an address is published. */
  readonly statusUrl: (address: string, key: string) => string;
};

/** A CREATE2 of the event: where it landed, the init code it sent, and the contract the journal names, if any. */
export type Create = {
  readonly contract: string | null;
  readonly address: string;
  readonly initCode: string;
};

/** A rebuilt artifact: its contract name, its source path, and its creation bytecode. */
export type Artifact = {
  readonly name: string;
  readonly source: string;
  readonly bytecode: string;
};

/** A contract to publish: `id` is `<source path>:<name>`, `args` its ABI-encoded constructor arguments, as hex. */
export type Target = {
  readonly contract: string;
  readonly address: string;
  readonly id: string;
  readonly args: string;
};

/** What one explorer ended with. `skipped` says why nothing was tried. */
export type ExplorerResult = {
  readonly explorer: ExplorerKind;
  readonly verified: readonly string[];
  readonly failed: readonly string[];
  readonly skipped: string | null;
};

const KINDS: readonly ExplorerKind[] = ['etherscan', 'blockscout'];

/** Etherscan's multichain API: the chain is a parameter. */
const ETHERSCAN_API = 'https://api.etherscan.io/v2/api';

/** Blockscout's central API: one host for every chain it serves. */
const BLOCKSCOUT_API = 'https://api.blockscout.com';

/** Where the deployment's `addresses.sol` is copied, relative to the package root, so its published path is too. */
const CONFIG_COPY_DIR = 'create2-deploy/.explorers';

/** The pause between two submissions: short with a key, longer on a keyless instance API. */
const SUBMIT_PAUSE_MS = 3_000;
const SUBMIT_PAUSE_WITH_KEY_MS = 300;
/** The waits between status reads after a submission. */
const STATUS_WAITS_MS: readonly number[] = [10_000, 15_000, 20_000, 30_000, 45_000, 60_000];
/** The waits before a submission that hit a rate limit is sent again. */
const RATE_LIMIT_WAITS_MS: readonly number[] = [30_000, 60_000, 120_000];
/** The longest failure reason printed: a submission's output holds every source file. */
const REASON_MAX = 200;

////////////////////////////////////////////////////////////////////////////////

/**
 * A call to the CREATE2 factory: its 32-byte salt, then the init code (lowercase, without `0x`).
 */
export function factoryCall(calldata: string): {
  readonly salt: string;
  readonly initCode: string;
} {
  const hex = calldata.replace(/^0x/i, '').toLowerCase();
  if (hex.length <= 64) throw new Error(`a factory call carries no init code after its salt: ${calldata}`);
  return {
    salt: `0x${hex.slice(0, 64)}`,
    initCode: hex.slice(64),
  };
}

/**
 * Does the stage submit anything? Not with `--dry-run`, not in a `--fork` simulation, and never on an anvil: a fork
 * keeps the chain id of the chain it forks, so its explorers would be asked about contracts that only it holds.
 */
export function submits(context: {
  readonly dryRun: boolean;
  readonly fork: string | null;
  readonly anvil: boolean;
}): boolean {
  return !context.dryRun && context.fork === null && !context.anvil;
}

/**
 * Match each create to the artifact whose creation bytecode starts its init code.
 *
 * When the journal names the contract, only artifacts of that name are tried; otherwise every artifact is. The
 * longest bytecode that starts the init code wins, so a short contract cannot claim a longer one's code; on a tie,
 * this package's own source (`pkg/`) wins over a dependency that compiles to the same bytes. The rest of the init
 * code is the constructor arguments. A create that nothing matches is a mismatch: the rebuild is not what was
 * deployed, and nothing about it may be published.
 */
export function matchCreates(
  creates: readonly Create[],
  artifacts: readonly Artifact[],
): {
  readonly targets: Target[];
  readonly mismatches: string[];
} {
  const code = (a: Artifact): string => a.bytecode.replace(/^0x/i, '').toLowerCase();
  const targets: Target[] = [];
  const mismatches: string[] = [];
  for (const create of creates) {
    const initCode = create.initCode.replace(/^0x/i, '').toLowerCase();
    const hit = artifacts
      .filter((a: Artifact) => create.contract === null || a.name === create.contract)
      .filter((a: Artifact) => code(a) !== '' && initCode.startsWith(code(a)))
      .sort((a: Artifact, b: Artifact) => {
        const longer = code(b).length - code(a).length;
        if (longer !== 0) return longer;
        const ours = Number(b.source.startsWith('pkg/')) - Number(a.source.startsWith('pkg/'));
        return ours !== 0 ? ours : a.source.localeCompare(b.source);
      })[0];
    if (hit === undefined) {
      mismatches.push(
        `${create.contract ?? 'a create'} at ${create.address}: no rebuilt artifact matches its init code`,
      );
      continue;
    }
    targets.push({
      contract: hit.name,
      address: create.address,
      id: `${hit.source}:${hit.name}`,
      args: initCode.slice(code(hit).length),
    });
  }
  return {
    targets,
    mismatches,
  };
}

/**
 * Validate the `explorers` of one chain entry. Absent means none. Throws on anything else that is not valid.
 */
export function parseExplorers(value: unknown, where: string): ExplorerConfig[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${where}: "explorers" must be an array.`);
  const out: ExplorerConfig[] = [];
  value.forEach((entry: unknown, i: number) => {
    const at = `${where}: explorers[${String(i)}]`;
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    if (!KINDS.includes(e.kind as ExplorerKind)) throw new Error(`${at}.kind must be one of ${KINDS.join(', ')}.`);
    const kind = e.kind as ExplorerKind;
    for (const key of Object.keys(e)) {
      if (key !== 'kind' && key !== 'url') throw new Error(`${at}: unknown key '${key}'.`);
    }
    if (out.some((x: ExplorerConfig) => x.kind === kind)) throw new Error(`${at}: ${kind} is listed twice.`);
    if (e.url === undefined) {
      out.push({ kind });
      return;
    }
    if (kind === 'etherscan') throw new Error(`${at}: etherscan takes no url, its API serves every chain.`);
    if (typeof e.url !== 'string' || !e.url.startsWith('https://')) throw new Error(`${at}.url must be an https URL.`);
    if (!e.url.endsWith('/api/')) throw new Error(`${at}.url must end with /api/, as forge expects.`);
    out.push({
      kind,
      url: e.url,
    });
  });
  return out;
}

/**
 * An explorer of the config, resolved for a chain: its endpoints, its key and its label.
 */
export function resolveExplorer(config: ExplorerConfig, chainId: string): Explorer {
  if (config.kind === 'etherscan') {
    return {
      kind: 'etherscan',
      label: 'etherscan',
      verifierUrl: null,
      keyVariable: 'ETHERSCAN_API_KEY',
      statusUrl: (address: string, key: string) =>
        `${ETHERSCAN_API}?chainid=${chainId}&module=contract&action=getsourcecode&address=${address}&apikey=${key}`,
    };
  }
  const instance = config.url;
  if (instance !== undefined) {
    return {
      kind: 'blockscout',
      label: `blockscout (${instance})`,
      verifierUrl: instance,
      keyVariable: null,
      statusUrl: (address: string) => `${instance}v2/smart-contracts/${address}`,
    };
  }
  return {
    kind: 'blockscout',
    label: `blockscout (${BLOCKSCOUT_API}, chain ${chainId})`,
    verifierUrl: `${BLOCKSCOUT_API}/v2/api?chain_id=${chainId}`,
    keyVariable: 'FHEVM_BLOCKSCOUT_API_KEY',
    statusUrl: (address: string, key: string) =>
      `${BLOCKSCOUT_API}/${chainId}/api/v2/smart-contracts/${address}?apikey=${key}`,
  };
}

/**
 * The explorers that create2-deploy.config.json lists for a chain, resolved for it. A chain that lists none has none.
 */
export function loadExplorers(chainId: string): readonly Explorer[] {
  const raw = readJson<{ allowedChains?: unknown }>(CHAINS_CONFIG_PATH);
  const chains = Array.isArray(raw?.allowedChains) ? (raw.allowedChains as unknown[]) : [];
  const entry = chains.find(
    (c: unknown) => typeof c === 'object' && c !== null && String((c as Record<string, unknown>).chainId) === chainId,
  ) as Record<string, unknown> | undefined;
  if (entry === undefined) return [];
  try {
    return parseExplorers(entry.explorers, `${CHAINS_CONFIG_PATH}, chain ${chainId}`).map((config: ExplorerConfig) =>
      resolveExplorer(config, chainId),
    );
  } catch (e) {
    return fail(`Error: ${(e as Error).message}`);
  }
}

/**
 * The arguments of `forge verify-contract` for one target on one explorer.
 *
 * `--skip-is-verified-check`: this stage asks each explorer itself, before and after, and forge's own check fails on
 * a Blockscout answer it cannot parse before anything is submitted. No `--watch`, and one attempt: forge's polling
 * and quick retries spend the explorer's rate limit, and the stage waits and reads the status back itself. The key
 * is never an argument: forge reads it from ETHERSCAN_API_KEY, so it appears in no process list and no log.
 */
export function verifyContractArgs(target: Target, explorer: Explorer, chainId: string): string[] {
  return [
    'verify-contract',
    target.address,
    target.id,
    '--chain',
    chainId,
    '--verifier',
    explorer.kind,
    ...(explorer.verifierUrl === null ? [] : ['--verifier-url', explorer.verifierUrl]),
    ...(target.args === '' ? [] : ['--constructor-args', `0x${target.args}`]),
    '--skip-is-verified-check',
    '--retries',
    '1',
  ];
}

/**
 * Did the explorer refuse because of its rate limit?
 */
export function isRateLimited(output: string): boolean {
  return /too many requests|rate limit/i.test(output);
}

/**
 * Why forge failed, in one line: the explorer's message, or its `Details`, never the payload forge prints with it,
 * which holds every source file. Anything else is cut short.
 */
export function submissionFailure(output: string): string {
  const message = /message=(.*?)(?:, result=|$)/m.exec(output)?.[1];
  if (message !== undefined) return message.trim().replace(/\.$/, '');
  const details = /Details: `([^`]*)`/.exec(output)?.[1];
  if (details !== undefined) return details;
  const first = output.split('\n').find((l: string) => l.trim() !== '' && !l.trim().startsWith('{')) ?? 'forge failed';
  return first.trim().slice(0, REASON_MAX);
}

/**
 * Which explorers verified every target, and which did not: one that failed a target, or was skipped.
 */
export function explorersOutcome(results: readonly ExplorerResult[]): {
  readonly complete: ExplorerKind[];
  readonly incomplete: ExplorerKind[];
} {
  const complete = results
    .filter((r: ExplorerResult) => r.skipped === null && r.failed.length === 0)
    .map((r: ExplorerResult) => r.explorer);
  return {
    complete,
    incomplete: results.map((r: ExplorerResult) => r.explorer).filter((kind: ExplorerKind) => !complete.includes(kind)),
  };
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The key of an explorer, read from its variable. Empty when it is not set or the explorer needs none.
 */
function _explorerKey(explorer: Explorer): string {
  const keys: Readonly<Record<KeyVariable, string | undefined>> = {
    ETHERSCAN_API_KEY: process.env.ETHERSCAN_API_KEY,
    FHEVM_BLOCKSCOUT_API_KEY: process.env.FHEVM_BLOCKSCOUT_API_KEY,
  };
  return explorer.keyVariable === null ? '' : (keys[explorer.keyVariable] ?? '');
}

/**
 * Is the source of `address` published on `explorer`? `null` when the explorer did not give a usable answer.
 */
async function _isVerified(explorer: Explorer, address: string, key: string): Promise<boolean | null> {
  try {
    const res = await fetch(explorer.statusUrl(address, key), { signal: AbortSignal.timeout(30_000) });
    if (explorer.kind === 'etherscan') {
      const body = (await res.json()) as {
        status?: string;
        result?: unknown;
      };
      if (body.status !== '1' || !Array.isArray(body.result)) return null;
      const source = (body.result[0] as { SourceCode?: unknown } | undefined)?.SourceCode;
      return typeof source === 'string' && source !== '';
    }
    if (res.status === 404) return false;
    if (!res.ok) return null;
    return ((await res.json()) as { is_verified?: unknown }).is_verified === true;
  } catch {
    return null;
  }
}

/**
 * After an accepted submission: `_isVerified`, asked again until it says yes or the waits run out.
 */
async function _settledVerified(explorer: Explorer, address: string, key: string): Promise<boolean | null> {
  let answer = await _isVerified(explorer, address, key);
  for (const wait of STATUS_WAITS_MS) {
    if (answer === true) return answer;
    await sleep(wait);
    answer = await _isVerified(explorer, address, key);
  }
  return answer;
}

/**
 * What one transaction of the creates stage created: nothing unless it called the CREATE2 factory, which reverts
 * when its create fails, so a mined call means code at the address its salt and init code give.
 */
function _factoryCreate(ctx: Ctx, hash: string, contract: string | null): Create[] {
  const tx = JSON.parse(captureOrFail('cast', ['tx', hash, '--json', '--rpc-url', ctx.opt.rpcUrl])) as {
    to?: string | null;
    input?: string;
  };
  if (typeof tx.to !== 'string' || tx.to.toLowerCase() !== FACTORY.toLowerCase() || tx.input === undefined) return [];
  const { salt, initCode } = factoryCall(tx.input);
  const initCodeHash = captureOrFail('cast', ['keccak', `0x${initCode}`]);
  const computed = captureOrFail('cast', [
    'compute-address',
    FACTORY,
    '--salt',
    salt,
    '--init-code-hash',
    initCodeHash,
  ]);
  const address = /0x[0-9a-fA-F]{40}/.exec(computed)?.[0];
  if (address === undefined) fail(`Error: cast compute-address printed no address for ${hash}: ${computed}`);
  return [
    {
      contract,
      address: address.toLowerCase(),
      initCode,
    },
  ];
}

/**
 * Every rebuilt artifact that has creation bytecode, from every source that defines one.
 */
function _loadArtifacts(buildOut: string): Artifact[] {
  const out: Artifact[] = [];
  for (const dir of readdirSync(buildOut)) {
    if (!dir.endsWith('.sol')) continue;
    for (const file of readdirSync(join(buildOut, dir))) {
      if (!file.endsWith('.json')) continue;
      const art = readJson<{
        bytecode?: { object?: string };
        metadata?: { settings?: { compilationTarget?: Record<string, string> } };
        ast?: { absolutePath?: string };
      }>(join(buildOut, dir, file));
      const source = Object.keys(art?.metadata?.settings?.compilationTarget ?? {})[0] ?? art?.ast?.absolutePath;
      const bytecode = art?.bytecode?.object ?? '';
      if (source !== undefined && bytecode !== '' && bytecode !== '0x') {
        out.push({
          name: file.slice(0, -'.json'.length),
          source,
          bytecode,
        });
      }
    }
  }
  return out;
}

/**
 * What the event created, matched to this checkout's build: the targets to publish, or why there are none.
 *
 * The forge environment is returned with them: the submissions compile the same sources, against the same copy of
 * the deployment's addresses.
 */
function _findTargets(ctx: Ctx):
  | {
      readonly targets: Target[];
      readonly env: NodeJS.ProcessEnv;
    }
  | string {
  const addresses = join(ctx.outDir, 'addresses.sol');
  if (!existsSync(addresses)) return `no ${addresses}: this deployment is not sealed.`;
  // Every mined transaction of the creates stage, sent by forge or found on chain afterwards: only the chain says
  // which of them called the factory, with what salt and code. A create sent by hand has no name in the journal.
  const creates = readJournal(ctx).filter(
    (e: JournalEntry) => e.stage === 'creates' && e.status === 'ok' && e.hash !== null,
  );
  if (creates.length === 0) return `the journal ${ctx.journalPath} holds no mined transaction of creates.`;

  ensureDir(join(PACKAGE_ROOT, CONFIG_COPY_DIR));
  copyFileSync(addresses, join(PACKAGE_ROOT, CONFIG_COPY_DIR, 'addresses.sol'));
  // Built into the run's own build and cache folders: scratch that a record never keeps, under names it knows.
  const buildOut = join(ctx.buildOut, 'explorers');
  const remapping = `${fhevmConfigRemappingPrefix()}=${join(PACKAGE_ROOT, CONFIG_COPY_DIR)}/`;
  const cachePath = join(ctx.outDir, 'cache', 'explorers');
  // An `env: {` literal with plain values, so the repository's env check, which reads it up to its first `}`,
  // sees every variable.
  const forge: { readonly env: NodeJS.ProcessEnv } = {
    env: {
      FOUNDRY_REMAPPINGS: remapping,
      FOUNDRY_OUT: buildOut,
      FOUNDRY_CACHE_PATH: cachePath,
    },
  };
  say(`  rebuilding the stack against ${addresses}`);
  if (run('forge', ['build', '--skip', 'test', ...ctx.forgeArgs], forge.env) !== 0) return 'the rebuild failed.';

  const sent = creates.flatMap((e: JournalEntry) =>
    _factoryCreate(ctx, e.hash ?? '', e.type === 'CREATE2' ? (e.contract ?? null) : null),
  );
  if (sent.length === 0) return `no transaction of creates in ${ctx.journalPath} called the CREATE2 factory.`;
  const { targets, mismatches } = matchCreates(sent, _loadArtifacts(buildOut));
  for (const m of mismatches) say(`    MISMATCH ${m}`);
  if (mismatches.length > 0) {
    return `${String(mismatches.length)} contract(s) do not match the rebuild: this checkout is not what was deployed.`;
  }
  say(`  every one of the ${String(targets.length)} contracts matches the init code it was deployed with.`);
  return {
    targets,
    env: forge.env,
  };
}

type SubmitParameters = {
  readonly target: Target;
  readonly explorer: Explorer;
  readonly chainId: string;
  readonly env: NodeJS.ProcessEnv;
  readonly label: string;
};

/**
 * One submission, through forge. A rate limit is waited out, longer each time, then the same submission is sent
 * again; any other refusal is returned at once. Returns forge's output.
 */
async function _submit(params: SubmitParameters): Promise<string> {
  const { target, explorer, chainId, env, label } = params;

  for (let attempt = 0; ; attempt++) {
    const r = spawnSync('forge', verifyContractArgs(target, explorer, chainId), {
      encoding: 'utf8',
      env: {
        ...process.env,
        ...env,
      },
      cwd: PACKAGE_ROOT,
    });
    const output = `${r.stdout}\n${r.stderr}`;
    const wait = RATE_LIMIT_WAITS_MS[attempt];
    if (!isRateLimited(output) || wait === undefined) return output;
    say(`         ${label}: ${explorer.kind} is rate-limiting, trying again in ${String(wait / 1000)} s`);
    await sleep(wait);
  }
}

type PublishOnParameters = {
  readonly explorer: Explorer;
  readonly targets: readonly Target[];
  readonly chainId: string;
  readonly env: NodeJS.ProcessEnv;
};

/**
 * Submit every target to one explorer, skipping what it already shows. Never throws.
 */
async function _publishOn(params: PublishOnParameters): Promise<ExplorerResult> {
  const { explorer, targets, chainId, env } = params;

  const key = _explorerKey(explorer);
  if (explorer.keyVariable !== null && key === '') {
    return {
      explorer: explorer.kind,
      verified: [],
      failed: [],
      skipped: `${explorer.keyVariable} is not set`,
    };
  }
  // forge reads the key of every Etherscan-compatible verifier from ETHERSCAN_API_KEY, Blockscout's included. Set
  // per explorer, so one explorer's key never reaches another; empty for an instance that needs none.
  const child: { readonly env: NodeJS.ProcessEnv } = {
    env: {
      ...env,
      ETHERSCAN_API_KEY: key,
    },
  };
  const pause = key === '' ? SUBMIT_PAUSE_MS : SUBMIT_PAUSE_WITH_KEY_MS;
  const verified: string[] = [];
  const failed: string[] = [];
  say('', `  --- ${explorer.label} ---`);
  for (const target of targets) {
    const label = `${target.contract.padEnd(24)} ${target.address}`;
    try {
      // Asked once: without a clear yes, submitting is cheaper than waiting for one.
      if ((await _isVerified(explorer, target.address, key)) === true) {
        say(`    ok   ${label} (already published)`);
        verified.push(target.address);
        continue;
      }
      const output = await _submit({
        target,
        explorer,
        chainId,
        env: child.env,
        label,
      });
      const accepted = /submitted contract for verification|successfully verified|already verified/i.test(output);
      // Read back only what the explorer accepted: a refused submission has nothing to wait for.
      const confirmed = accepted ? await _settledVerified(explorer, target.address, key) : false;
      if (confirmed === true || (confirmed === null && accepted)) {
        say(`    ok   ${label}${confirmed === true ? '' : ' (accepted; the explorer did not answer the read-back)'}`);
        verified.push(target.address);
      } else {
        say(`    FAIL ${label}: ${submissionFailure(output)}`);
        failed.push(target.address);
      }
    } catch (e) {
      say(`    FAIL ${label}: ${(e as Error).message}`);
      failed.push(target.address);
    }
    await sleep(pause);
  }
  return {
    explorer: explorer.kind,
    verified,
    failed,
    skipped: null,
  };
}

/**
 * The stage. Returns whether it did its whole job: every target matched, and published on every explorer (or, in a
 * dry run, matched). The caller decides what an unfinished job means: nothing in `all`, exit 1 when run alone.
 */
export async function stageExplorers(ctx: Ctx, title: string): Promise<boolean> {
  banner(title);
  const explorers = loadExplorers(ctx.chainId);
  const submitting = submits({
    dryRun: ctx.opt.dryRun,
    fork: ctx.opt.fork,
    anvil: isAnvil(ctx.opt.rpcUrl),
  });
  if (explorers.length === 0 && submitting) {
    say(`  chain ${ctx.chainId} lists no explorer in ${CHAINS_CONFIG_PATH}: nothing to publish.`);
    return true;
  }
  const again = `${ctx.flow.name}-cli --stage explorers`;
  const found = _findTargets(ctx);
  if (typeof found === 'string') {
    warn(found, `Nothing was submitted. Fix it, then run: ${again}`);
    return false;
  }
  if (!submitting) {
    for (const t of found.targets) say(`    match ${t.contract.padEnd(24)} ${t.address}  ${t.id}`);
    const why = ctx.opt.dryRun ? '--dry-run' : ctx.opt.fork !== null ? 'a fork simulation' : 'an anvil';
    const where = explorers.length === 0 ? '' : ` to ${explorers.map((e: Explorer) => e.kind).join(', ')}`;
    say(`  dry run (${why}): nothing submitted${where}.`);
    return true;
  }

  // One explorer after the other, each on its own: what one does never changes what the other does.
  const results: ExplorerResult[] = [];
  for (const explorer of explorers)
    results.push(
      await _publishOn({
        explorer,
        targets: found.targets,
        chainId: ctx.chainId,
        env: found.env,
      }),
    );

  say('');
  for (const r of results) {
    const failed = r.failed.length > 0 ? `, ${String(r.failed.length)} failed` : '';
    const state =
      r.skipped !== null
        ? `skipped: ${r.skipped}`
        : `${String(r.verified.length)}/${String(found.targets.length)} published${failed}`;
    say(`  ${r.explorer.padEnd(10)} ${state}`);
  }
  const { incomplete } = explorersOutcome(results);
  if (incomplete.length > 0) {
    warn(
      `not published everywhere yet: ${incomplete.join(', ')}.`,
      `The stack itself is complete. To try again, run: ${again}`,
    );
  }
  return incomplete.length === 0;
}
