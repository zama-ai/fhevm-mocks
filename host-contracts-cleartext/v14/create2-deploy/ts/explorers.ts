/**
 * The `explorers` stage: publish the source of a deployed stack on the block explorers of its chain.
 *
 * Read-only on chain: it sends no transaction, needs no key, and can be run again at any time. Each explorer is
 * independent of the others, and in `--stage all` a missing verification never fails the deploy: the stack is
 * complete once `verify` passes, and an explorer outage is not a fact about the stack.
 *
 * What it publishes is never assumed. The stack is rebuilt against the deployment's own `addresses.sol`, and each
 * contract is matched against the init code that its CREATE2 actually sent through the factory: the matched
 * artifact names the source, and what follows its bytecode is the constructor arguments. A contract that no
 * artifact matches is reported and never submitted.
 *
 * The rebuild uses the run's generated forge config (`--config-path`, as every other forge build of the tool): the
 * package's own foundry.toml, next to soldeer.lock, makes `forge build` hash the dependencies first, which crashes
 * on a checkout whose dependencies are a symlink. The submissions use the package's foundry.toml, which resolves to
 * the same settings: `forge verify-contract` takes no config path and does not hash. The deployment's
 * `addresses.sol` is copied into the package (`create2-deploy/.explorers/`, ignored by git), not read from the out
 * dir: the source paths of a compilation become the file names an explorer publishes, and forge writes them
 * relative to the package root, which an out dir anywhere on the operator's machine is not.
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fhevmConfigRemappingPrefix } from '../../internal/configRemapping.ts';
import { CHAINS_CONFIG_PATH, FACTORY, isAnvil, PACKAGE_ROOT, readJournal, type Ctx } from './common.ts';
import { banner, captureOrFail, ensureDir, fail, readJson, run, say, sleep, warn } from './utils.ts';

export type ExplorerKind = 'etherscan' | 'blockscout';

/**
 * One explorer of a chain. Etherscan's API serves every chain, so it has no URL. Blockscout without a URL is its
 * central API, which serves a chain by its id and needs a key; with a URL it is one instance's own `/api/`, which
 * needs no key and is slower: Blockscout no longer documents its rate limits.
 */
export type Explorer = { readonly kind: ExplorerKind; readonly url: string | null };

/** A CREATE2 of the deploy: the contract the journal names, where it landed, and the init code it sent. */
/**
 * A CREATE2 of the event: where it landed, the init code it sent, and the contract the journal names, if any. A
 * create sent by hand is journaled from the chain, with no name: then only its code says what it is.
 */
export type Create = { readonly contract: string | null; readonly address: string; readonly initCode: string };

/** A rebuilt artifact: its contract name, its source path, and its creation bytecode. */
export type Artifact = { readonly name: string; readonly source: string; readonly bytecode: string };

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

/** A call to the CREATE2 factory: its 32-byte salt, then the init code (lowercase, without `0x`). */
export function factoryCall(calldata: string): { readonly salt: string; readonly initCode: string } {
  const hex = calldata.replace(/^0x/i, '').toLowerCase();
  if (hex.length <= 64) throw new Error(`a factory call carries no init code after its salt: ${calldata}`);
  return { salt: `0x${hex.slice(0, 64)}`, initCode: hex.slice(64) };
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
): { readonly targets: Target[]; readonly mismatches: string[] } {
  const targets: Target[] = [];
  const mismatches: string[] = [];
  for (const create of creates) {
    const initCode = create.initCode.replace(/^0x/i, '').toLowerCase();
    const code = (a: Artifact): string => a.bytecode.replace(/^0x/i, '').toLowerCase();
    const hits = artifacts
      .filter((a) => create.contract === null || a.name === create.contract)
      .filter((a) => code(a) !== '' && initCode.startsWith(code(a)))
      .sort((a, b) => {
        const longer = code(b).length - code(a).length;
        if (longer !== 0) return longer;
        const ours = Number(b.source.startsWith('pkg/')) - Number(a.source.startsWith('pkg/'));
        return ours !== 0 ? ours : a.source.localeCompare(b.source);
      });
    const hit = hits[0];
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
      args: initCode.slice(hit.bytecode.replace(/^0x/i, '').length),
    });
  }
  return { targets, mismatches };
}

/** Validate the `explorers` of one chain entry. Absent means none. Throws on anything else that is not valid. */
export function parseExplorers(value: unknown, where: string): Explorer[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${where}: "explorers" must be an array.`);
  const out: Explorer[] = [];
  value.forEach((entry: unknown, i: number) => {
    const at = `${where}: explorers[${String(i)}]`;
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    if (!KINDS.includes(e.kind as ExplorerKind)) throw new Error(`${at}.kind must be one of ${KINDS.join(', ')}.`);
    const kind = e.kind as ExplorerKind;
    for (const key of Object.keys(e)) {
      if (key !== 'kind' && key !== 'url') throw new Error(`${at}: unknown key '${key}'.`);
    }
    if (kind === 'etherscan') {
      if (e.url !== undefined) throw new Error(`${at}: etherscan takes no url, its API serves every chain.`);
      out.push({ kind, url: null });
    } else {
      if (e.url === undefined) {
        out.push({ kind, url: null });
      } else {
        if (typeof e.url !== 'string' || !e.url.startsWith('https://'))
          throw new Error(`${at}.url must be an https URL.`);
        if (!e.url.endsWith('/api/')) throw new Error(`${at}.url must end with /api/, as forge expects.`);
        out.push({ kind, url: e.url });
      }
    }
    if (out.filter((x) => x.kind === kind).length > 1) throw new Error(`${at}: ${kind} is listed twice.`);
  });
  return out;
}

/** The explorers that create2-deploy.config.json lists for a chain. A chain that lists none has none. */
export function loadExplorers(chainId: string): readonly Explorer[] {
  const raw = readJson<{ allowedChains?: unknown }>(CHAINS_CONFIG_PATH);
  const chains = Array.isArray(raw?.allowedChains) ? (raw.allowedChains as unknown[]) : [];
  const entry = chains.find(
    (c) => typeof c === 'object' && c !== null && String((c as Record<string, unknown>).chainId) === chainId,
  ) as Record<string, unknown> | undefined;
  if (entry === undefined) return [];
  try {
    return parseExplorers(entry.explorers, `${CHAINS_CONFIG_PATH}, chain ${chainId}`);
  } catch (e) {
    return fail(`Error: ${(e as Error).message}`);
  }
}

/**
 * The arguments of `forge verify-contract` for one target on one explorer.
 *
 * `--skip-is-verified-check`: this stage asks each explorer itself, before and after, and forge's own check
 * fails on a Blockscout answer it cannot parse before anything is submitted. No `--watch`: forge's polling spends
 * the free rate limit of an explorer, and the stage reads the status back itself. The Etherscan key is never an
 * argument: forge reads it from ETHERSCAN_API_KEY, so it appears in no process list and no log.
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
    ...verifierUrlArgs(explorer, chainId),
    ...(target.args === '' ? [] : ['--constructor-args', `0x${target.args}`]),
    '--root',
    PACKAGE_ROOT,
    '--skip-is-verified-check',
    // One attempt: the stage waits out a rate limit itself, and forge's quick retries only spend more of it.
    '--retries',
    '1',
  ];
}

/** The generated forge config of this run: the path `--config-path` names in the tool's forge arguments. */
function generatedConfigPath(ctx: Ctx): string | null {
  const at = ctx.forgeArgs.indexOf('--config-path');
  return at < 0 ? null : (ctx.forgeArgs[at + 1] ?? null);
}

/** The `--verifier-url` of an explorer, if it needs one. */
function verifierUrlArgs(explorer: Explorer, chainId: string): string[] {
  if (explorer.kind === 'etherscan') return [];
  return ['--verifier-url', explorer.url ?? `${BLOCKSCOUT_API}/v2/api?chain_id=${chainId}`];
}

/** The environment variable that holds the key of an explorer, or null when it needs none. */
export function explorerKeyVariable(explorer: Explorer): string | null {
  if (explorer.kind === 'etherscan') return 'ETHERSCAN_API_KEY';
  return explorer.url === null ? 'FHEVM_BLOCKSCOUT_API_KEY' : null;
}

/** The key of an explorer, from its variable. Empty when it is not set or the explorer needs none. */
function explorerKey(explorer: Explorer): string {
  switch (explorerKeyVariable(explorer)) {
    case 'ETHERSCAN_API_KEY':
      return process.env.ETHERSCAN_API_KEY ?? '';
    case 'FHEVM_BLOCKSCOUT_API_KEY':
      return process.env.FHEVM_BLOCKSCOUT_API_KEY ?? '';
    case null:
      return '';
    default:
      return fail('Error: an explorer key variable that explorerKey does not read.');
  }
}

/** Did the explorer refuse because of its rate limit? */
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
  const first = output.split('\n').find((l) => l.trim() !== '' && !l.trim().startsWith('{')) ?? 'forge failed';
  return first.trim().slice(0, REASON_MAX);
}

/**
 * What the results mean for the run. An explorer is complete when it verified every target and skipped nothing.
 * In `--stage all` the exit code is always 0: the deploy is done whatever the explorers say. Run on its own, the
 * stage exits 1 when any explorer is incomplete, so a script can tell.
 */
export function explorersOutcome(
  results: readonly ExplorerResult[],
  mode: 'all' | 'stage',
): { readonly exitCode: number; readonly complete: ExplorerKind[]; readonly incomplete: ExplorerKind[] } {
  const complete = results.filter((r) => r.skipped === null && r.failed.length === 0).map((r) => r.explorer);
  const incomplete = results.filter((r) => !complete.includes(r.explorer)).map((r) => r.explorer);
  return { exitCode: mode === 'stage' && incomplete.length > 0 ? 1 : 0, complete, incomplete };
}

////////////////////////////////////////////////////////////////////////////////

/** Is the source of `address` published on `explorer`? `null` when the explorer did not give a usable answer. */
async function isVerified(
  explorer: Explorer,
  chainId: string,
  address: string,
  apiKey: string,
): Promise<boolean | null> {
  try {
    if (explorer.kind === 'etherscan') {
      const url = `${ETHERSCAN_API}?chainid=${chainId}&module=contract&action=getsourcecode&address=${address}&apikey=${apiKey}`;
      const body = (await (await fetch(url, { signal: AbortSignal.timeout(30_000) })).json()) as {
        status?: string;
        result?: unknown;
      };
      if (body.status !== '1' || !Array.isArray(body.result)) return null;
      const source = (body.result[0] as { SourceCode?: unknown } | undefined)?.SourceCode;
      return typeof source === 'string' && source !== '';
    }
    const url =
      explorer.url === null
        ? `${BLOCKSCOUT_API}/${chainId}/api/v2/smart-contracts/${address}?apikey=${apiKey}`
        : `${explorer.url}v2/smart-contracts/${address}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return false;
    if (!res.ok) return null;
    const body = (await res.json()) as { is_verified?: unknown };
    return body.is_verified === true;
  } catch {
    return null;
  }
}

/** After an accepted submission: `isVerified`, asked again until it says yes or the waits run out. */
async function settledVerified(
  explorer: Explorer,
  chainId: string,
  address: string,
  apiKey: string,
): Promise<boolean | null> {
  let answer = await isVerified(explorer, chainId, address, apiKey);
  for (const wait of STATUS_WAITS_MS) {
    if (answer === true) return answer;
    await sleep(wait);
    answer = await isVerified(explorer, chainId, address, apiKey);
  }
  return answer;
}

/** The rebuilt artifacts of the given contract names, every source that defines one. */
/**
 * What one transaction of the creates stage put on chain: nothing, unless it called the CREATE2 factory and code is
 * now at the address its salt and init code give.
 */
function factoryCreate(ctx: Ctx, hash: string, contract: string | null): Create[] {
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
  const address = (/0x[0-9a-fA-F]{40}/.exec(computed)?.[0] ?? '').toLowerCase();
  if (address === '' || captureOrFail('cast', ['codesize', address, '--rpc-url', ctx.opt.rpcUrl]) === '0') return [];
  return [{ contract, address, initCode }];
}

/** Every rebuilt artifact that has creation bytecode, from every source that defines one. */
function loadArtifacts(buildOut: string): Artifact[] {
  const out: Artifact[] = [];
  for (const dir of readdirSync(buildOut)) {
    if (!dir.endsWith('.sol')) continue;
    for (const file of readdirSync(join(buildOut, dir))) {
      if (!file.endsWith('.json')) continue;
      const name = file.slice(0, -'.json'.length);
      const path = join(buildOut, dir, file);
      const art = readJson<{
        bytecode?: { object?: string };
        metadata?: { settings?: { compilationTarget?: Record<string, string> } };
        ast?: { absolutePath?: string };
      }>(path);
      const target = Object.keys(art?.metadata?.settings?.compilationTarget ?? {})[0] ?? art?.ast?.absolutePath;
      const bytecode = art?.bytecode?.object ?? '';
      if (target !== undefined && bytecode !== '' && bytecode !== '0x') out.push({ name, source: target, bytecode });
    }
  }
  return out;
}

/**
 * One submission, through forge. A rate limit is waited out, longer each time, then the same submission is sent
 * again; any other refusal is returned at once. Returns forge's output.
 */
async function submit(
  target: Target,
  explorer: Explorer,
  chainId: string,
  env: NodeJS.ProcessEnv,
  label: string,
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const r = spawnSync('forge', verifyContractArgs(target, explorer, chainId), {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
    const output = `${r.stdout}\n${r.stderr}`;
    const wait = RATE_LIMIT_WAITS_MS[attempt];
    if (!isRateLimited(output) || wait === undefined) return output;
    say(`         ${label}: ${explorer.kind} is rate-limiting, trying again in ${String(wait / 1000)} s`);
    await sleep(wait);
  }
}

/** Submit every target to one explorer, skipping what it already shows. Never throws. */
async function publishOn(
  explorer: Explorer,
  targets: readonly Target[],
  chainId: string,
  env: NodeJS.ProcessEnv,
): Promise<ExplorerResult> {
  const keyVariable = explorerKeyVariable(explorer);
  const apiKey = explorerKey(explorer);
  if (keyVariable !== null && apiKey === '') {
    return { explorer: explorer.kind, verified: [], failed: [], skipped: `${keyVariable} is not set` };
  }
  // forge reads the key of every Etherscan-compatible verifier from ETHERSCAN_API_KEY, Blockscout's included.
  // Set per explorer, so one explorer's key never reaches another; empty for an instance that needs none.
  const child: { readonly env: NodeJS.ProcessEnv } = { env: { ...env, ETHERSCAN_API_KEY: apiKey } };
  const pause = apiKey === '' ? SUBMIT_PAUSE_MS : SUBMIT_PAUSE_WITH_KEY_MS;
  const verified: string[] = [];
  const failed: string[] = [];
  const where = explorer.kind === 'etherscan' ? '' : ` (${explorer.url ?? `${BLOCKSCOUT_API}, chain ${chainId}`})`;
  say('', `  --- ${explorer.kind}${where} ---`);
  for (const target of targets) {
    const label = `${target.contract.padEnd(24)} ${target.address}`;
    try {
      // Asked once: without a clear yes, submitting is cheaper than waiting for one.
      if ((await isVerified(explorer, chainId, target.address, apiKey)) === true) {
        say(`    ok   ${label} (already published)`);
        verified.push(target.address);
        continue;
      }
      const output = await submit(target, explorer, chainId, child.env, label);
      const accepted = /submitted contract for verification|successfully verified|already verified/i.test(output);
      // Read back only what the explorer accepted: a refused submission has nothing to wait for.
      const confirmed = accepted ? await settledVerified(explorer, chainId, target.address, apiKey) : false;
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
  return { explorer: explorer.kind, verified, failed, skipped: null };
}

/**
 * The stage. Returns the exit code: see `explorersOutcome`. In `--stage all` it never stops the run, and a
 * problem before any submission (no journal, a mismatch) is a warning there too.
 */
export async function stageExplorers(ctx: Ctx, mode: 'all' | 'stage', title: string): Promise<number> {
  banner(title);
  const explorers = loadExplorers(ctx.chainId);
  const submitting = submits({ dryRun: ctx.opt.dryRun, fork: ctx.opt.fork, anvil: isAnvil(ctx.opt.rpcUrl) });
  if (explorers.length === 0 && submitting) {
    say(`  chain ${ctx.chainId} lists no explorer in ${CHAINS_CONFIG_PATH}: nothing to publish.`);
    return 0;
  }
  const again = `${ctx.flow.name}-cli --stage explorers`;
  const notDone = (why: string): number => {
    warn(why, `Nothing was submitted. Fix it, then run: ${again}`);
    // Run on its own, a stage that could not do its job says so, explorers or none; in `all` it never fails.
    return mode === 'stage' ? 1 : 0;
  };

  const addresses = join(ctx.outDir, 'addresses.sol');
  if (!existsSync(addresses)) return notDone(`no ${addresses}: this deployment is not sealed.`);
  // Every mined transaction of the creates stage, sent by forge or found on chain afterwards: only the chain says
  // which of them called the factory, with what salt and code, and so which contract landed where.
  const creates = readJournal(ctx).filter((e) => e.stage === 'creates' && e.status === 'ok' && e.hash !== null);
  if (creates.length === 0) return notDone(`the journal ${ctx.journalPath} holds no mined transaction of creates.`);

  // The rebuild, against the deployment's addresses, with the package's own config and paths.
  ensureDir(join(PACKAGE_ROOT, CONFIG_COPY_DIR));
  copyFileSync(addresses, join(PACKAGE_ROOT, CONFIG_COPY_DIR, 'addresses.sol'));
  // Inside the run's own build and cache folders: scratch that a record never keeps, under names it already knows.
  const buildOut = join(ctx.buildOut, 'explorers');
  const remapping = `${fhevmConfigRemappingPrefix()}=${join(PACKAGE_ROOT, CONFIG_COPY_DIR)}/`;
  const config = generatedConfigPath(ctx);
  if (config === null) return notDone('this run has no generated forge config (preflight did not run).');
  const cachePath = join(ctx.outDir, 'cache', 'explorers');
  const forge: { readonly env: NodeJS.ProcessEnv } = {
    env: {
      FOUNDRY_REMAPPINGS: remapping,
      FOUNDRY_OUT: buildOut,
      FOUNDRY_CACHE_PATH: cachePath,
    },
  };
  const env = forge.env;
  say(`  rebuilding the stack against ${addresses}`);
  // `--config-path`, as the engine's own builds: forge ignores FOUNDRY_CONFIG here, and the package's foundry.toml,
  // next to soldeer.lock, makes `forge build` hash the dependencies, which crashes when they are a symlink.
  if (run('forge', ['build', '--skip', 'test', '--root', PACKAGE_ROOT, '--config-path', config], env) !== 0) {
    return notDone('the rebuild failed.');
  }

  const sent = creates.flatMap((e) =>
    factoryCreate(ctx, e.hash ?? '', e.type === 'CREATE2' ? (e.contract ?? null) : null),
  );
  if (sent.length === 0) return notDone(`no transaction of creates in ${ctx.journalPath} called the CREATE2 factory.`);
  const { targets, mismatches } = matchCreates(sent, loadArtifacts(buildOut));
  if (mismatches.length > 0) {
    for (const m of mismatches) say(`    MISMATCH ${m}`);
    return notDone(
      `${String(mismatches.length)} contract(s) do not match the rebuild: this checkout is not what was deployed.`,
    );
  }
  say(`  every one of the ${String(targets.length)} contracts matches the init code it was deployed with.`);
  if (!submitting) {
    for (const t of targets) say(`    match ${t.contract.padEnd(24)} ${t.address}  ${t.id}`);
    say(
      `  dry run (${ctx.opt.dryRun ? '--dry-run' : ctx.opt.fork !== null ? 'a fork simulation' : 'an anvil'}): nothing submitted` +
        (explorers.length === 0 ? '.' : ` to ${explorers.map((e) => e.kind).join(', ')}.`),
    );
    return 0;
  }

  // One explorer after the other, each on its own: what one does never changes what the other does.
  const results: ExplorerResult[] = [];
  for (const explorer of explorers) results.push(await publishOn(explorer, targets, ctx.chainId, env));

  const outcome = explorersOutcome(results, mode);
  say('');
  for (const r of results) {
    const state =
      r.skipped !== null
        ? `skipped: ${r.skipped}`
        : `${String(r.verified.length)}/${String(targets.length)} published${r.failed.length > 0 ? `, ${String(r.failed.length)} failed` : ''}`;
    say(`  ${r.explorer.padEnd(10)} ${state}`);
  }
  if (outcome.incomplete.length > 0) {
    warn(
      `not published everywhere yet: ${outcome.incomplete.join(', ')}.`,
      `The stack itself is complete. To try again, run: ${again}`,
    );
  }
  return outcome.exitCode;
}
