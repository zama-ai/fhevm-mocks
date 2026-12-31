// Shared machinery for the two CREATE2 coordinators, `ts/deploy-testnet.ts` and `upgrade/ts/testnet.ts`,
// which operators run through the `deploy-cli` and `upgrade/upgrade-cli` launchers.
//
// The split is by WHAT VARIES, not by size. Both flows want the same everything-except-the-stages:
// argument parsing, the config file, the out-dir identity check, the chain and factory preflight, signer
// resolution, the reorg/finality waits, the journal, the seal gate, and the one `forge script` invocation
// that broadcasts a stage. What differs is the stage list, the help text, and which stages need a chain
// or a key — so those seven things arrive as a `Flow` descriptor and everything else lives here.
//
// Why not a base class or a single coordinator with a `--mode` flag: the two flows have genuinely
// different preconditions. A deploy asserts nothing exists yet; an upgrade asserts a specific stack
// already does, and must never touch its ownership or its pausers. Sharing the plumbing while keeping the
// stage tables apart is what keeps each one's preconditions readable in one place.
//
// Distinct from `utils.ts`, which is dependency-free and knows nothing about this deploy at all.

import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import {
  appendJsonl,
  capture,
  captureOrFail,
  ensureDir,
  fail,
  failIfRpcError,
  heartbeat,
  hexToNumber,
  isInside,
  lastChildOutput,
  pad,
  readJson,
  readJsonl,
  removeIfPresent,
  runLogged,
  sameAddress,
  banner,
  say,
  sleep,
  transcriptActive,
  warn,
} from './utils.ts';
import { fhevmConfigRemappingPrefix } from '../../internal/configRemapping.ts';

////////////////////////////////////////////////////////////////////////////////

/**
 * A stage name. Left as a plain string here because the two flows have different stage sets; each
 * coordinator declares its own union and passes the list in via `Flow`.
 */
export type Stage = string;

/**
 * Everything that differs between the deploy and the upgrade.
 *
 * A handful of fields, which is the honest measure of how much the two flows actually diverge: the rest
 * of this file is identical for both. Adding a flow means writing one of these plus its stage functions.
 */
export type Flow = {
  /** For messages and the journal, e.g. `deploy` or `upgrade`. */
  readonly name: string;
  /** `--help` output. */
  readonly help: string;
  /** Auto-discovered config file name, e.g. `deploy.config.json`. */
  readonly defaultConfigName: string;
  /** Every accepted `--stage` value, including the pseudo-stages and `all`. */
  readonly stages: readonly Stage[];
  /** What `--stage all` runs, in order. */
  readonly runOrder: readonly Stage[];
  /** The steps `--report` tabulates. */
  readonly reportSteps: ReadonlyArray<{
    readonly label: string;
    readonly title: string;
  }>;
  /** Does this stage talk to a node at all? */
  readonly needsChain: (stage: Stage) => boolean;
  /** Does this stage need the deployer resolved from the keystore, at the cost of a password prompt? */
  readonly needsDeployerKey: (stage: Stage) => boolean;
  /** The stages that send a transaction FROM THE ADMIN (besides `all`), so preflight checks its funds. */
  readonly adminSendingStages: readonly Stage[];
  /**
   * The stages that only READ the chain, so they never unlock a keystore: the deployer and the admin come
   * from the manifest, and the admin keystore is not checked against `admin` (nothing is signed with it).
   */
  readonly readOnlyStages: readonly Stage[];
  /**
   * The roles of the live stack this flow changes, in the order the help and the banner list them: the previous
   * generation's for an upgrade, this generation's (EXISTING_ROLES) for a hotfix, none for a deploy. Only these
   * are accepted as flags, read from a previous manifest, and handed to the forge scripts.
   */
  readonly existingRoles: readonly string[];
};

export type Options = {
  readonly rpcUrl: string;
  readonly account: string;
  /** How stages sign. Null only for the read-only stages, which sign nothing. */
  readonly signer: Signer | null;
  /** Who signs step F on the admin's behalf, when anything does. */
  readonly adminSigner: Signer | null;
  readonly admin: string;
  /** True when `admin` was not given and was read off the admin signer (keystore or anvil). */
  readonly adminDerived: boolean;
  readonly deploymentId: string;
  readonly pauser: string | null;
  readonly adminAccount: string | null;
  readonly confirmations: number;
  /**
   * `--gas-estimate-multiplier`: percent applied to the node's gas estimate of each sent transaction;
   * null = forge's default.
   */
  readonly gasEstimateMultiplier: number | null;
  readonly minBlockOverride: number | null;
  readonly outDirArg: string | null;
  /** `--fork <url>`: a simulation against that anvil fork, which is then the only send target; else null. */
  readonly fork: string | null;
  readonly stage: Stage;
  readonly dryRun: boolean;
  readonly useFinality: boolean;
  readonly noConfirm: boolean;
  /** false = this deployment needs no git-committed seal. See confirmSealed. */
  readonly requireGitSeal: boolean;
  /** Trust the artifacts already in the out dir instead of rebuilding. See _stageCompute. */
  readonly noBuild: boolean;
  /** Pass -vvvv to forge, so its execution traces are printed. See traceArgs. */
  readonly verbose: boolean;
  /** Where the stable half came from, or null if it was all typed. Shown in the preflight banner. */
  readonly configPath: string | null;

  // ---- upgrade only; empty / null for a deploy ----

  /** The live stack being upgraded (see ExistingAddresses). Empty for a deploy. */
  readonly existing: ExistingAddresses;
  /** Where each `existing` role came from: 'manifest', 'config', or the flag that set it. */
  readonly existingSource: Readonly<Record<string, string>>;
  /** The previous generation's manifest, when one was given. Seeds `existing` at the lowest precedence. */
  readonly previousManifest: PreviousManifest | null;
  /** `--deployment`: the stack folder whose latest event is the live stack, or null. See findLatestEvent. */
  readonly deployment: LatestEvent | null;
  /** Path to the KMS migration seed, or null to reconstruct it from the live stack plus defaults. */
  readonly migrationPath: string | null;
  /** Directory containing the previous generation's ABIs for the before/after getter survey. */
  readonly previousAbiDir: string | null;
  /**
   * Cleartext handles already recorded in the live `CleartextDB`, whose values must survive the upgrade.
   *
   * Optional and repeatable, and its emptiness is REPORTED rather than silently tolerated: without one,
   * verify can only prove the stack still works, not that existing data survived. Two different claims.
   */
  readonly handles: readonly string[];
};

/**
 * The JSON config file: what this deployment IS.
 *
 * Deliberately does NOT include stage, dryRun, minBlock or yes — those are what a single invocation
 * DOES, and pinning them in a file turns every invocation into the same one. loadConfigFile rejects
 * them by name rather than ignoring them.
 */
export type ConfigFile = {
  readonly rpcUrl?: string;
  readonly account?: string;
  readonly admin?: string;
  readonly deploymentId?: string;
  readonly pauser?: string;
  readonly adminAccount?: string;
  readonly confirmations?: number;
  /** --gas-estimate-multiplier: a property of the chain's gas rules, so it may live with the deployment. */
  readonly gasEstimateMultiplier?: number;
  readonly outDir?: string;
  /** Positive form of --no-finality: `false` disables the finality wait. */
  readonly finality?: boolean;
  /** Positive form of --no-git: `false` means this deployment needs no committed seal. */
  readonly git?: boolean;
  /** Re-points only: the live stack's addresses. Too many flags to retype. */
  readonly existing?: ExistingAddresses;
  /** Upgrade only: path to the KMS migration seed. */
  readonly migration?: string;
  /** Upgrade only: previous generation ABI directory. */
  readonly previousAbiDir?: string;
  /** Re-points only: the live stack's sealed manifest, seeding the addresses above. */
  readonly previousManifest?: string;
  /** Upgrade only: handles whose cleartext values must survive. */
  readonly handles?: readonly string[];
};

/** Command line before the config file is merged under it. `null` means "not given". */
export type CliArgs = {
  configPath: string | null;
  rpcUrl: string | null;
  account: string | null;
  admin: string | null;
  deploymentId: string | null;
  pauser: string | null;
  adminAccount: string | null;
  confirmations: number | null;
  gasEstimateMultiplier: number | null;
  outDirArg: string | null;
  /** `--fork <url>`, as typed. */
  forkUrl: string | null;
  /** `--real <deploymentId>`: the operator names the real stack a sending run changes. */
  realStack: string | null;
  useFinality: boolean | null;
  minBlockOverride: number | null;
  stage: Stage | null;
  dryRun: boolean;
  noConfirm: boolean;
  requireGitSeal: boolean | null;
  noBuild: boolean;
  verbose: boolean;
  /** Upgrade only. Merged over the config file's `existing` block, so a single address can be overridden. */
  readonly existing: Record<string, string>;
  migrationPath: string | null;
  previousAbiDir: string | null;
  previousManifestPath: string | null;
  /** `--deployment <stack folder>`, as typed. */
  deploymentDir: string | null;
  readonly handles: string[];
};

/** Mutable run state. The shell version kept these as globals; they are threaded explicitly here. */
export type Ctx = {
  /** What varies between the deploy and the upgrade. */
  readonly flow: Flow;
  readonly opt: Options;
  readonly outDir: string;
  readonly buildOut: string;
  readonly broadcastDir: string;
  readonly journalPath: string;
  readonly deployer: string;
  chainId: string;
  useFinality: boolean;
  // The stages set it, in deploy-testnet.ts and repoint.ts.
  // eslint-disable-next-line fhevm-devex/readonly-parameters
  stageLabel: string;
  /**
   * `--root <package> --config-path <generated foundry.toml>`, appended to every forge invocation so
   * forge may write to the out dir wherever it is. Set by prepareForgeConfig, in preflight.
   */
  forgeArgs: readonly string[];
};

/**
 * One transaction in the journal: sent by this tooling (from forge's broadcast records), recovered from
 * the chain, or observed (a multisig's step F, which no local key sent).
 *
 * Append-only: a later line with the SAME hash supersedes an earlier one — `unmined` becoming mined,
 * a block hash filled in, a reorg re-read. readJournal keeps the last line per hash.
 *
 *   status    ok | REVERTED   mined, per its receipt
 *             unmined         SENT (it has a hash) but no receipt yet: in the mempool, dropped, or reorged out
 *   blockHash                 with `block`, proof of WHERE it was mined: a reorg changes the hash at that height
 *   recovered                 how a line the run itself did not write got here: `broadcast-file` (forge's own
 *                             records), `nonce-scan` (found on chain from a stage-start anchor)
 */
export type JournalEntry = {
  readonly kind?: 'tx';
  readonly stage: string;
  readonly script?: string;
  readonly hash: string | null;
  readonly type?: string | null;
  readonly contract?: string | null;
  readonly address?: string | null;
  readonly function?: string | null;
  readonly from?: string | null;
  readonly nonce?: number | null;
  readonly block: number | null;
  readonly blockHash?: string | null;
  readonly gasUsed?: number | null;
  readonly status: 'ok' | 'REVERTED' | 'unmined';
  readonly recovered?: 'broadcast-file' | 'nonce-scan';
  readonly observed?: boolean;
  readonly note?: string;
  readonly ts?: number | null;
};

/**
 * Written BEFORE forge is started for a broadcasting stage, so that even a run killed the instant after
 * it sent something leaves a trace: who was about to send, from which nonce, from which block. At startup,
 * nonces the journal cannot account for are looked up on chain from here (reconcileJournal).
 */
export type JournalStageStart = {
  readonly kind: 'stage-start';
  readonly stage: string;
  readonly script: string;
  readonly from: string;
  readonly nonce: number;
  readonly head: number;
  readonly ts: number;
};

/**
 * A transaction's block is final: the chain's settled block (finalized tag, or `confirmations` deep with
 * --no-finality) had reached it, AND the block at that height still had the recorded hash.
 */
export type JournalFinalized = {
  readonly kind: 'finalized';
  readonly hash: string;
  readonly block: number;
  readonly blockHash: string;
  readonly settledBlock: number;
  readonly rule: string;
  readonly ts: number;
};

export type JournalLine = JournalEntry | JournalStageStart | JournalFinalized;

export type ForgeReceipt = {
  readonly transactionHash: string;
  readonly blockNumber?: string;
  readonly blockHash?: string;
  readonly status?: string;
  readonly gasUsed?: string;
};

/** The shape of forge's broadcast/<Script>/<chainId>/run-*.json that this reads. */
export type ForgeRun = {
  readonly timestamp?: number;
  readonly transactions?: ReadonlyArray<{
    readonly hash: string | null;
    readonly transactionType?: string;
    readonly contractName?: string;
    readonly contractAddress?: string;
    readonly function?: string | null;
    readonly transaction?: {
      readonly from?: string;
      readonly nonce?: string;
    };
  }>;
  readonly receipts?: readonly ForgeReceipt[];
};

export type Manifest = {
  readonly chainId?: number;
  readonly deploymentId?: string;
  readonly deployer?: string;
  readonly admin?: string;
  /** Deploy only: the optional operator pauser, the zero address when none. */
  readonly pauser0?: string;
  /** The tool's git commit at `compute` (stampSeal); null when the tool is not a git checkout. */
  readonly toolCommit?: string | null;
  /** The package version the tool ran at, `0.<generation>.<patch>` (stampSeal). Absent in older seals. */
  readonly packageVersion?: string;
  /** The record this one starts from (stampSeal); absent in a deploy. See previousLink. */
  readonly previous?: RecordLink;
  readonly address?: Record<string, string>;
};

/** A sealed manifest's link to the record it starts from: where it is, and the hash of its exact bytes. */
export type RecordLink = {
  /** Relative to this manifest's folder, as the record will be archived (see previousLink). */
  readonly path: string;
  readonly sha256: string;
  readonly deploymentId: string;
  readonly chainId: number;
  readonly version: string;
  readonly packageVersion?: string;
};

////////////////////////////////////////////////////////////////////////////////

/**
 * Located from this file's own path, not from the caller's working directory, so the tool can be run
 * from anywhere. _main() chdirs to PACKAGE_ROOT before touching forge, because forge resolves script
 * paths, remappings and fs_permissions against the directory holding foundry.toml.
 *
 * Paths are resolved BEFORE that chdir, so they mean what the operator meant: a path typed on the
 * command line is relative to the caller's directory, and a path written in a config file is relative
 * to that file's directory. An operator folder can therefore live anywhere — its config says
 * `"outDir": "out"` and that means the `out` beside it.
 */
export const INVOCATION_DIR = process.cwd();

/** `create2-deploy/`. This file lives in `create2-deploy/ts/`, one level below. */
export const DRAFT_DIR = dirname(import.meta.dirname);
export const PACKAGE_ROOT = dirname(DRAFT_DIR);
/** Relative on purpose: forge resolves script paths against the project root it runs in. */
export const SCRIPT_DIR = 'create2-deploy/script';

/**
 * Baked into every salt: `0.<generation>`, MAJOR_MINOR only — a patch release must not move the addresses. Read
 * from the package's own version (`pkg/package.json`, written by `fhevm-npm version apply`), never typed here.
 */
export const FHEVM_VERSION = majorMinorOf(packageVersion());

export const FACTORY = '0x4e59b44847b379578588920cA78FbF26c0B4956C';

/**
 * The factory's runtime code hash.
 *
 * WHY THIS IS A CONSTANT RATHER THAN COMPUTED. Computing it is trivial — checkFactory already does
 * `keccak(eth_getCode(FACTORY))` on the target chain. But deriving the EXPECTED value from the same
 * chain being checked compares a value against itself and can never fail. The gate exists to catch a
 * DIFFERENT contract squatting this address on some chain, and "different" is only meaningful
 * against a reference that did not come from that chain. The nonce path makes the identical argument
 * about a different value in scripts/deploy.sh: "an 'expected' value fetched from the thing under
 * test always matches, which is not a check."
 *
 * NOT Sepolia-specific, despite where it was first read: mainnet, Sepolia, Holesky and base-sepolia
 * all return this, and it is also what anvil pre-deploys locally. The factory is the same deployed
 * bytes everywhere by construction — that is the entire point of a deterministic-deployment proxy.
 *
 * PROVENANCE: read it off mainnet or Sepolia; do not transcribe it from memory or from a
 * blog post": read off mainnet and Sepolia, which agree. Re-verify with
 *
 *     cast keccak "$(cast code 0x4e59b44847b379578588920cA78FbF26c0B4956C --rpc-url <rpc>)"
 *
 * The runtime is the EIP-3860-aware variant, whose leading PUSH32 mask rejects initcode at or above
 * the 49152-byte limit. Shorter bytecode for this address circulates in older write-ups; it is stale,
 * which is exactly why the value must be read rather than recalled.
 */
export const FACTORY_CODEHASH = '0x2fa86add0aed31f33a762c9d88e807c475bd51d0f52bd0955754b2608f7e4989';

/**
 * Testnets only. This is the cleartext stack — FHE is replaced by plaintext and the KMS /
 * coprocessor signer keys derive from the published FHEVM_MNEMONIC at documented HD paths. On a
 * testnet that is the POINT: the js-sdk relayer must hold those keys for cleartext decryption to
 * work. On mainnet it is total compromise.
 *
 * This list binds OUR tooling and nobody
 * else's — the address set is replayable onto mainnet by anyone, and no allow-list here can stop it.
 *
 * The list lives in `create2-deploy/create2-deploy.config.json`, committed, so adding a testnet is a
 * reviewed one-line diff rather than a code change. KNOWN_MAINNET_CHAIN_IDS stays in code on purpose:
 * it is the backstop that keeps an edit to that file from opening a mainnet.
 */
export const CHAINS_CONFIG_PATH = join(DRAFT_DIR, 'create2-deploy.config.json');

export type AllowedChain = {
  readonly chainId: string;
  readonly name: string;
};

/** Refused even when listed in create2-deploy.config.json. Not exhaustive: a backstop, not the rule. */
export const KNOWN_MAINNET_CHAIN_IDS: readonly string[] = [
  '1', // Ethereum
  '10', // OP Mainnet
  '56', // BNB Smart Chain
  '79', // Zenith mainnet
  '100', // Gnosis
  '137', // Polygon PoS
  '324', // zkSync Era
  '8453', // Base
  '42161', // Arbitrum One
  '42170', // Arbitrum Nova
  '43114', // Avalanche C-Chain
  '59144', // Linea
  '534352', // Scroll
];

/**
 * Read and validate the allow-list. Any problem with the file is fatal: an unreadable list allows nothing.
 */
export function loadAllowedChains(): readonly AllowedChain[] {
  const path = CHAINS_CONFIG_PATH;
  if (!existsSync(path)) fail(`Error: no chain allow-list at ${path}.`);
  let raw: unknown;
  try {
    raw = readJson<unknown>(path);
  } catch {
    fail(`Error: ${path} is not valid JSON.`);
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) fail(`Error: ${path} is not a JSON object.`);
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key !== '//' && key !== 'allowedChains') fail(`Error: unknown key '${key}' in ${path}.`);
  }
  if (!Array.isArray(obj.allowedChains) || obj.allowedChains.length === 0) {
    fail(`Error: ${path} needs a non-empty "allowedChains" array.`);
  }

  const chains = obj.allowedChains.map((entry: unknown, i: number): AllowedChain => {
    const e = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    if (typeof e.chainId !== 'number' || !Number.isSafeInteger(e.chainId) || e.chainId <= 0) {
      fail(`Error: ${path} allowedChains[${String(i)}].chainId must be a positive integer.`);
    }
    if (typeof e.name !== 'string' || e.name === '') {
      fail(`Error: ${path} allowedChains[${String(i)}].name must be a non-empty string.`);
    }
    const chainId = String(e.chainId);
    if (KNOWN_MAINNET_CHAIN_IDS.includes(chainId)) {
      fail(
        `Error: ${path} lists chain ${chainId} (${e.name}), which is a MAINNET.`,
        "       The cleartext stack's signer keys come from a published mnemonic; on a mainnet anyone",
        '       can sign for it. Remove the entry.',
      );
    }
    return {
      chainId,
      name: e.name,
    };
  });

  const ids = chains.map((c: AllowedChain) => c.chainId);
  if (new Set(ids).size !== ids.length) fail(`Error: ${path} lists a chain id twice.`);
  return chains;
}

/** Where the default `.out` dir lives, when neither --out-dir nor a config file names one. */
export const FS_ROOT = DRAFT_DIR;

/**
 * Where deployment records are archived: `deployments/` at the repository root
 * (`host-contracts-cleartext/v<N>/../..`).
 */
export const RECORDS_DIR = resolve(PACKAGE_ROOT, '..', '..', 'deployments');

////////////////////////////////////////////////////////////////////////////////

export const CONFIG_KEYS: readonly string[] = [
  'rpcUrl',
  'account',
  'admin',
  'deploymentId',
  'pauser',
  'adminAccount',
  'confirmations',
  'gasEstimateMultiplier',
  'outDir',
  'finality',
  'git',
  'existing',
  'migration',
  'previousAbiDir',
  'previousManifest',
  'handles',
];

/** Rejected in a config file by name, so the message can say where they belong instead. */
export const CLI_ONLY_KEYS: readonly string[] = [
  'stage',
  'dryRun',
  'minBlock',
  'noConfirm',
  'report',
  'noBuild',
  'verbose',
];

////////////////////////////////////////////////////////////////////////////////

export const HOST_ROLES: readonly string[] = [
  'ACL_ADDRESS',
  'FHEVM_EXECUTOR_ADDRESS',
  'KMS_VERIFIER_ADDRESS',
  'INPUT_VERIFIER_ADDRESS',
  'HCU_LIMIT_ADDRESS',
  'PROTOCOL_CONFIG_ADDRESS',
  'KMS_GENERATION_ADDRESS',
  'CLEARTEXT_ARITHMETIC_ADDRESS',
  'CLEARTEXT_DB_ADDRESS',
  'PAUSER_SET_ADDRESS',
];

/** The stack's UUPS proxies: every host role but the PauserSet, which is not upgradeable. */
export const PROXY_ROLES: readonly string[] = HOST_ROLES.filter((role: string) => role !== 'PAUSER_SET_ADDRESS');

/** Widest role name is IMPL_CLEARTEXT_ARITHMETIC_ADDRESS, at 34. */
export const ROLE_WIDTH = 34;

/** Width of the rule under a report step's header. Sized to the block+status+hash columns. */
export const RULE_WIDTH = 92;

/**
 * The steps a report accounts for, in run order, keyed by the label each stage tags its journal
 * entries with. `compute` is absent because it sends nothing — its evidence is the manifest.
 */

////////////////////////////////////////////////////////////////////////////////

export const ANVIL_MNEMONIC = 'test test test test test test test test test test test junk';

/** Account 0 deploys; account 1 is the admin that takes root in step F. Matches anvil-config.json. */
export const ANVIL_DEPLOYER_INDEX = 0;
export const ANVIL_ADMIN_INDEX = 1;

/**
 * The addresses of a stack that ALREADY EXISTS, supplied by the operator.
 *
 * Only a re-point (an upgrade or a hotfix) uses this; a deploy derives every address it needs. Keyed by
 * the role names the manifest and the generated `addresses.sol` use, so a value read here can be written straight out
 * without a second naming convention to keep in step.
 *
 * Never REQUIRED to come from a previous manifest: a stack may have been deployed by the nonce path, by
 * an older revision, or by someone else, and a tool that only upgrades what it deployed itself is
 * unusable exactly when it matters. `--previous-manifest` is therefore a seed and not a source — it
 * fills these in when one exists, and loses to both the config file and the flags.
 *
 * However they arrive, a typo bakes into the new implementations, which is why every entry is validated
 * against the live chain before anything is computed.
 */
export type ExistingAddresses = Readonly<Record<string, string>>;

/**
 * A previous generation's sealed manifest, read and cross-checked.
 *
 * `deployer` and `admin` are carried for the banner only. Asserting them would be wrong: ownership can
 * legitimately have moved through the offer/accept path since the deploy, and the upgrade's own verify
 * is what establishes who owns the stack now.
 */
export type PreviousManifest = {
  readonly path: string;
  readonly chainId: number;
  readonly deploymentId: string;
  readonly deployer: string | null;
  readonly admin: string | null;
  /** Only the flow's existingRoles. A deploy manifest also names roles a re-point must not be given. */
  readonly address: ExistingAddresses;
};

/** This generation's live stack: every host role, then the ACLOwner. What a hotfix must be given. */
export const EXISTING_ROLES: readonly string[] = [...HOST_ROLES, 'ACL_OWNER'];

/** `--acl` -> `ACL_ADDRESS`. The CLI spelling of each role above; a flow accepts those of its existingRoles. */
export const EXISTING_FLAGS: Readonly<Record<string, string>> = {
  '--acl': 'ACL_ADDRESS',
  '--fhevm-executor': 'FHEVM_EXECUTOR_ADDRESS',
  '--kms-verifier': 'KMS_VERIFIER_ADDRESS',
  '--input-verifier': 'INPUT_VERIFIER_ADDRESS',
  '--hcu-limit': 'HCU_LIMIT_ADDRESS',
  '--protocol-config': 'PROTOCOL_CONFIG_ADDRESS',
  '--kms-generation': 'KMS_GENERATION_ADDRESS',
  '--cleartext-arithmetic': 'CLEARTEXT_ARITHMETIC_ADDRESS',
  '--cleartext-db': 'CLEARTEXT_DB_ADDRESS',
  '--pauser-set': 'PAUSER_SET_ADDRESS',
  '--acl-owner': 'ACL_OWNER',
};

/**
 * `ACL_ADDRESS` -> `--acl`. The reverse of EXISTING_FLAGS, for messages that name what to pass.
 */
export function existingFlagFor(role: string): string {
  return Object.entries(EXISTING_FLAGS).find(([, r]: [string, string]) => r === role)?.[0] ?? `--${role.toLowerCase()}`;
}

/**
 * Read a previous generation's manifest, and refuse one that is not this deployment's.
 *
 * A manifest from a different stack names addresses that are all real and all wrong, and they get baked
 * into the new implementations' creation code — the one failure mode this flag adds over typing the
 * flags. It is also the one a manifest can answer about itself, so deploymentId is checked here, before
 * anything touches a node. The chain half is _checkPreviousManifest, which needs one.
 *
 * Missing roles are NOT an error: the config file and the flags layer over this, and _validateExisting is
 * what decides whether the roles ended up complete.
 */
export function loadPreviousManifest(path: string, deploymentId: string, roles: readonly string[]): PreviousManifest {
  if (!existsSync(path)) fail(`Error: no manifest at ${path} (--previous-manifest).`);
  const raw = readJson<Manifest>(path);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail(`Error: ${path} is not a JSON object (--previous-manifest).`);
  }

  if (typeof raw.chainId !== 'number' || typeof raw.deploymentId !== 'string' || raw.deploymentId === '') {
    fail(
      `Error: ${path} is missing chainId or deploymentId.`,
      '       Both are what make a manifest checkable rather than merely readable, so a file without',
      '       them is not accepted as one. Pass the addresses as flags instead.',
    );
  }

  if (raw.deploymentId !== deploymentId) {
    fail(
      'Error: --previous-manifest is not this deployment.',
      `         manifest deploymentId  ${raw.deploymentId}`,
      `         --deployment-id        ${deploymentId}`,
      '',
      '       A manifest from a different stack names live addresses that are all real and all',
      '       wrong. Point at the deploy that produced the stack you are upgrading.',
    );
  }

  const address: Record<string, string> = {};
  for (const role of roles) {
    const value = raw.address?.[role];
    if (value === undefined || value === '') continue;
    if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
      fail(`Error: ${path} has a malformed ${role}: ${value}`);
    }
    address[role] = value;
  }

  return {
    path,
    chainId: raw.chainId,
    deploymentId: raw.deploymentId,
    deployer: raw.deployer ?? null,
    admin: raw.admin ?? null,
    address,
  };
}

/**
 * How a stage signs: a forge keystore account, or an index into the public anvil mnemonic.
 *
 * A tagged union rather than a nullable account name because the two produce DIFFERENT forge flags,
 * and because it puts the anvil-only restriction in one place — `resolveSigner` is the only thing that
 * can mint the `anvil` variant, and it refuses unless the node answers `anvil_nodeInfo`.
 */
export type Signer =
  | {
      readonly kind: 'keystore';
      readonly account: string;
    }
  | {
      readonly kind: 'anvil';
      readonly index: number;
    }
  /** `--fork` without keys: the address itself, impersonated on the fork (forge `--unlocked`). */
  | {
      readonly kind: 'impersonated';
      readonly address: string;
    };

/**
 * Flags for `forge script`. Note the PLURAL names: forge takes `--mnemonics` / `--mnemonic-indexes`,
 * while `cast wallet` takes the singular `--mnemonic` / `--mnemonic-index`. They are not interchangeable,
 * and passing the wrong pair fails with an unhelpful clap error.
 */
export function forgeSignerArgs(signer: Signer): string[] {
  if (signer.kind === 'impersonated') return ['--unlocked'];
  return signer.kind === 'keystore'
    ? ['--account', signer.account]
    : ['--mnemonics', ANVIL_MNEMONIC, '--mnemonic-indexes', String(signer.index)];
}

/**
 * Flags for `cast wallet address` — the singular spellings.
 */
export function castSignerArgs(signer: Signer): string[] {
  if (signer.kind === 'impersonated') fail('Error: internal: an impersonated signer has no key to ask cast about.');
  return signer.kind === 'keystore'
    ? ['--account', signer.account]
    : ['--mnemonic', ANVIL_MNEMONIC, '--mnemonic-index', String(signer.index)];
}

export function signerAddress(signer: Signer): string {
  if (signer.kind === 'impersonated') return signer.address;
  return captureOrFail('cast', ['wallet', 'address', ...castSignerArgs(signer)]);
}

export function describeSigner(signer: Signer): string {
  if (signer.kind === 'impersonated') return `${signer.address}, impersonated on the fork`;
  return signer.kind === 'keystore' ? `keystore '${signer.account}'` : `anvil account ${String(signer.index)}`;
}

/**
 * Is this RPC an anvil?
 *
 * `anvil_nodeInfo` is the discriminator: anvil answers it, and every other node returns JSON-RPC
 * -32601 "Method not found". Chain id is NOT used — anvil happily runs with any chain id (`--chain-id`,
 * or a fork inheriting the upstream one), so 31337 both misses forked anvils and could be spoofed by a
 * private chain configured to claim it.
 */
export function isAnvil(rpcUrl: string): boolean {
  return capture('cast', ['rpc', 'anvil_nodeInfo', '--rpc-url', rpcUrl]).ok;
}

export function rejectRawPrivateKey(flag: string, value: string): void {
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(value)) return;
  fail(
    `Error: ${flag} takes a forge KEYSTORE NAME, not a private key.`,
    '       (The value looks like one, so it is not being echoed here. If it is a real key,',
    '        treat it as compromised — it may already be in your shell history.)',
    '',
    '       Import it once, then pass the name:',
    '         cast wallet import my-deployer --interactive',
    `         ${flag} my-deployer`,
  );
}

////////////////////////////////////////////////////////////////////////////////

////////////////////////////////////////////////////////////////////////////////

export function parseCliArgs(flow: Flow, argv: readonly string[]): CliArgs {
  const cli: CliArgs = {
    configPath: null,
    rpcUrl: null,
    account: null,
    admin: null,
    deploymentId: null,
    pauser: null,
    adminAccount: null,
    confirmations: null,
    gasEstimateMultiplier: null,
    outDirArg: null,
    useFinality: null,
    minBlockOverride: null,
    stage: null,
    dryRun: false,
    noConfirm: false,
    requireGitSeal: null,
    noBuild: false,
    verbose: false,
    existing: {},
    migrationPath: null,
    previousAbiDir: null,
    previousManifestPath: null,
    deploymentDir: null,
    forkUrl: null,
    realStack: null,
    handles: [],
  };

  const need = (i: number, flag: string): string => {
    const v = argv[i + 1];
    if (v === undefined) fail(`Error: ${flag} requires a value.`);
    return v;
  };

  for (let i = 0; i < argv.length; i++) {
    // argv[i] is `string | undefined` under noUncheckedIndexedAccess, and the loop bound makes it
    // never actually undefined — but the switch has to say so rather than assert it.
    const a = argv[i] ?? '';
    switch (a) {
      case '--config':
        cli.configPath = need(i, a);
        i++;
        break;
      case '--rpc-url':
        cli.rpcUrl = need(i, a);
        i++;
        break;
      case '--account':
        cli.account = need(i, a);
        i++;
        break;
      case '--admin':
        cli.admin = need(i, a);
        i++;
        break;
      case '--deployment-id':
        cli.deploymentId = need(i, a);
        i++;
        break;
      case '--pauser':
        cli.pauser = need(i, a);
        i++;
        break;
      case '--admin-account':
        cli.adminAccount = need(i, a);
        i++;
        break;
      case '--confirmations':
        cli.confirmations = Number(need(i, a));
        i++;
        break;
      case '--gas-estimate-multiplier':
        cli.gasEstimateMultiplier = parseGasEstimateMultiplier(need(i, a), a);
        i++;
        break;
      case '--min-block':
        cli.minBlockOverride = Number(need(i, a));
        i++;
        break;
      case '--out-dir':
        cli.outDirArg = need(i, a);
        i++;
        break;
      case '--stage':
        cli.stage = need(i, a);
        i++;
        break;
      case '--report':
        cli.stage = 'report';
        break;
      case '--dry-run':
        cli.dryRun = true;
        break;
      case '--no-finality':
        cli.useFinality = false;
        break;
      case '--no-confirm':
        cli.noConfirm = true;
        break;
      case '--no-git':
        cli.requireGitSeal = false;
        break;
      case '--no-build':
        cli.noBuild = true;
        break;
      case '-v':
      case '--verbose':
        cli.verbose = true;
        break;
      case '--migration':
        cli.migrationPath = need(i, a);
        i += 1;
        break;
      case '--previous-abi-dir':
        cli.previousAbiDir = need(i, a);
        i += 1;
        break;
      case '--previous-manifest':
        cli.previousManifestPath = need(i, a);
        i += 1;
        break;
      case '--deployment':
        cli.deploymentDir = need(i, a);
        i += 1;
        break;
      case '--fork':
        cli.forkUrl = need(i, a);
        i += 1;
        break;
      case '--real':
        cli.realStack = need(i, a);
        i += 1;
        break;
      case '--handle':
        // Repeatable rather than comma-separated: a handle is 66 characters and a missed comma would
        // produce one unusable value instead of an error.
        cli.handles.push(need(i, a));
        i += 1;
        break;
      case '-h':
      case '--help':
        say(flow.help);
        process.exit(0);
      // The --help case above ends in `process.exit`, which is `never` — but the rule cannot see that,
      // and `allowUnreachableCode: false` forbids adding the `break` that would otherwise silence it.
      // The directive has to be the line immediately before `default`, or it applies to a comment.
      // eslint-disable-next-line no-fallthrough
      default: {
        // The flow's `existing` address flags, from one table rather than a case each.
        const role = EXISTING_FLAGS[a];
        if (role !== undefined && flow.existingRoles.includes(role)) {
          cli.existing[role] = need(i, a);
          i += 1;
          break;
        }
        fail(`Error: unknown argument '${a}'. Try --help.`);
      }
    }
  }
  return cli;
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Load the JSON config, if there is one.
 *
 * A deployment spans many invocations, and retyping five identity flags every time is how they drift
 * — which is the whole reason preflight has to check them against the seal. A config file removes
 * the retyping, so the drift it guards against becomes much less likely in the first place.
 *
 * It holds only the STABLE half of the arguments: what this deployment IS. The per-invocation half —
 * which stage to run, whether to dry-run, the reorg floor for one manual step — stays on the command
 * line, and is rejected here with a pointer rather than silently accepted. A config that pinned
 * `stage: "all"` would turn every invocation into a full deploy.
 *
 * Unknown keys are rejected too. A typo in `deploymentId` would otherwise surface as "missing
 * required argument" three functions later, or worse, silently select a different address set.
 */

////////////////////////////////////////////////////////////////////////////////

export function loadConfigFile(
  flow: Flow,
  explicitPath: string | null,
): {
  readonly cfg: ConfigFile;
  readonly path: string | null;
} {
  // Without --config, the conventional name in the CURRENT directory, and nowhere else: an operator runs
  // the CLI from their deployment folder. Falling back to a second location would silently pick up a
  // different deployment's config whenever someone forgot to cd.
  const path = explicitPath ?? join(INVOCATION_DIR, flow.defaultConfigName);

  if (!existsSync(path)) {
    // An explicit --config that is not there is an error; the conventional path simply not existing
    // is the normal case for someone passing everything on the command line.
    if (explicitPath !== null) fail(`Error: no config file at ${path}`);
    return {
      cfg: {},
      path: null,
    };
  }

  const cfg = readJson<Record<string, unknown>>(path);
  if (cfg === null || typeof cfg !== 'object' || Array.isArray(cfg)) {
    fail(`Error: ${path} is not a JSON object.`);
  }

  for (const key of Object.keys(cfg)) {
    if (CONFIG_KEYS.includes(key)) continue;
    if (CLI_ONLY_KEYS.includes(key)) {
      fail(
        `Error: '${key}' is not allowed in ${path}.`,
        '       The config file holds what this deployment IS, not what one invocation DOES.',
        `       Pass --${key.replace(/[A-Z]/g, (c: string) => '-' + c.toLowerCase())} on the command line.`,
      );
    }
    fail(`Error: unknown key '${key}' in ${path}.`, `       allowed: ${CONFIG_KEYS.join(', ')}`);
  }
  if (cfg.gasEstimateMultiplier !== undefined) {
    // A JSON number: the string form is for the command line, where every value is a string.
    parseGasEstimateMultiplier(cfg.gasEstimateMultiplier, `"gasEstimateMultiplier" in ${path}`, false);
  }

  return {
    cfg: cfg,
    path,
  };
}

////////////////////////////////////////////////////////////////////////////////

export type ResolveOptionsParameters = {
  readonly flow: Flow;
  readonly cli: CliArgs;
  readonly cfg: ConfigFile;
  readonly configPath: string | null;
};

/**
 * Merge the config file under the command line, then validate.
 *
 * PRECEDENCE: an explicit flag always wins. That is what makes a config file safe to keep around —
 * `--stage creates --dry-run` against a pinned deployment needs no other arguments, and a one-off
 * `--rpc-url` override does not require editing the file.
 */

////////////////////////////////////////////////////////////////////////////////

// eslint-disable-next-line max-lines-per-function
export function resolveOptions(params: ResolveOptionsParameters): Options {
  const { flow, cli, cfg, configPath } = params;

  const stage: Stage = cli.stage ?? 'all';
  if (!flow.stages.includes(stage)) {
    fail(`Error: unknown --stage '${stage}'.`, `       one of: ${flow.stages.join(', ')}`);
  }

  // --deployment: the stack folder's latest event is the live stack. Its config is the LOWEST layer (below the
  // config file and the flags, so a fork's --rpc-url wins), and its sealed manifest is the previous one.
  let deployment: LatestEvent | null = null;
  if (cli.deploymentDir !== null) {
    if (flow.name === 'deploy') {
      fail('Error: --deployment names a deployed stack, and a deploy creates a new one. Use --deployment-id.');
    }
    if (cli.previousManifestPath !== null || cfg.previousManifest !== undefined) {
      fail(
        'Error: --deployment and a previous manifest are two answers to one question.',
        "       --deployment takes the stack folder's latest event as the previous manifest; drop",
        '       --previous-manifest (or "previousManifest" in the config file).',
      );
    }
    const found = findLatestEvent(resolve(cli.deploymentDir));
    if (typeof found === 'string') fail(`Error: --deployment ${cli.deploymentDir}: ${found}`);
    deployment = found;
  }
  const stack: ConfigFile = deployment?.config ?? {};

  // --fork: a simulation. The fork is the ONLY send target, so it must be an anvil (a real node never is),
  // and a config's or a record's accounts are ignored: without --account / --admin-account it runs keyless,
  // creates from anvil's test account 0 and the admin impersonated on the fork.
  const fork = cli.forkUrl;
  if (fork !== null) {
    if (flow.name === 'deploy') {
      fail('Error: --fork simulates a re-point of a deployed stack (upgrade, hotfix), not a deploy.');
    }
    if (cli.rpcUrl !== null) fail('Error: --fork is the send target of a simulation; drop --rpc-url.');
    if (!isAnvil(fork)) {
      fail(
        `Error: --fork ${fork} did not answer anvil_nodeInfo: it is not an anvil fork.`,
        '       A simulation must never reach a real chain. Start one: anvil --fork-url <rpc> --port <port>',
      );
    }
  }
  const rpcUrl = fork ?? cli.rpcUrl ?? cfg.rpcUrl ?? stack.rpcUrl ?? '';
  const account = fork !== null ? (cli.account ?? '') : (cli.account ?? cfg.account ?? stack.account ?? '');
  let admin = cli.admin ?? cfg.admin ?? stack.admin ?? '';
  const deploymentId = cli.deploymentId ?? cfg.deploymentId ?? deployment?.stack ?? '';
  const adminAccount =
    fork !== null ? (cli.adminAccount ?? null) : (cli.adminAccount ?? cfg.adminAccount ?? stack.adminAccount ?? null);
  if (deployment !== null) {
    // The stack folder IS the deploymentId, and its latest event sealed the admin: anything else typed is
    // another stack, or a typo that would upgrade the right stack under the wrong identity.
    if (deploymentId !== deployment.stack) {
      fail(`Error: --deployment-id ${deploymentId} is not the stack ${deployment.stack} that --deployment names.`);
    }
    const sealedAdmin = deployment.admin;
    if (admin !== '' && sealedAdmin !== null && admin.toLowerCase() !== sealedAdmin.toLowerCase()) {
      fail(
        `Error: --admin ${admin} is not the admin ${sealedAdmin} the latest event of ${deployment.stack} sealed.`,
        '       An upgrade never changes the admin; a different one means a different stack.',
      );
    }
  }

  const missing = (flag: string, key: string): string =>
    configPath === null
      ? `Error: ${flag} is required (or put "${key}" in a config file - see --help).`
      : `Error: ${flag} is required, and "${key}" is not in ${configPath}.`;

  if (rpcUrl === '') fail(missing('--rpc-url', 'rpcUrl'));

  // Before the value reaches `cast`, which would print it in its own error.
  if (account !== '') rejectRawPrivateKey('--account', account);
  if (adminAccount !== null) rejectRawPrivateKey('--admin-account', adminAccount);

  // --account is optional in exactly one case: a local anvil, where the funded accounts come from a
  // mnemonic that is public knowledge. Anywhere else it stays mandatory —
  // the deployer key owns ACLOwner until step F, so a testnet run must not accept an unprotected key.
  //
  // The probe runs only when the operator has actually omitted --account, so an unreachable node
  // cannot break the flows that supplied one. Read-only stages sign nothing and skip it entirely.
  let signer: Signer | null = null;
  if (account !== '') {
    signer = {
      kind: 'keystore',
      account,
    };
  } else if (flow.needsDeployerKey(stage)) {
    if (!isAnvil(rpcUrl)) {
      fail(
        missing('--account', 'account'),
        '',
        `       ${rpcUrl} did not answer anvil_nodeInfo, so it is not an anvil. The keystore-free`,
        '       default exists only for a local anvil rehearsal, whose funded accounts come from a',
        '       PUBLIC mnemonic. On any other chain the deployer key owns ACLOwner until step F',
        '       completes, so it has to be a keystore:',
        '',
        '         cast wallet import my-deployer --interactive',
        '         --account my-deployer',
      );
    }
    signer = {
      kind: 'anvil',
      index: ANVIL_DEPLOYER_INDEX,
    };
  } else if (flow.needsChain(stage) && isAnvil(rpcUrl)) {
    // Preserve the unattended local rehearsal for stages sent by anvil's admin account, without
    // turning a read-only or external-admin stage on a real chain into a deployer-key requirement.
    signer = {
      kind: 'anvil',
      index: ANVIL_DEPLOYER_INDEX,
    };
  }

  // Step F is sent by the admin. With a keystore that is --admin-account; on anvil it is simply the
  // next account, so the rehearsal completes unattended instead of stopping to poll for a transaction
  // no one is going to send.
  if (fork !== null && adminAccount === null && admin === '' && flow.needsChain(stage)) {
    fail(
      'Error: a keyless --fork simulation impersonates the admin, so it needs its address: --deployment or --admin.',
    );
  }
  const adminSigner: Signer | null =
    adminAccount !== null
      ? {
          kind: 'keystore',
          account: adminAccount,
        }
      : fork !== null && admin !== ''
        ? {
            kind: 'impersonated',
            address: admin,
          }
        : signer?.kind === 'anvil'
          ? {
              kind: 'anvil',
              index: ANVIL_ADMIN_INDEX,
            }
          : null;

  if (deploymentId === '') fail(missing('--deployment-id', 'deploymentId'));

  // A re-point that sends to a real chain changes a real stack, and must say which, by name: reusing a record's
  // config (its real RPC, its keystores) with a forgotten --fork or --rpc-url must stop here, not upgrade it.
  // `--real <deploymentId>` is that statement. A deploy creates a new stack, and is not concerned.
  if (flow.name !== 'deploy' && fork === null) {
    const sends = !cli.dryRun && (stage === 'all' || stage === 'creates' || flow.adminSendingStages.includes(stage));
    if (sends || cli.realStack !== null) {
      const anvil = isAnvil(rpcUrl);
      if (cli.realStack !== null && anvil) {
        fail(`Error: --real names a run on a real chain, but ${rpcUrl} is an anvil. Drop --real.`);
      }
      if (sends && !anvil && cli.realStack !== deploymentId) {
        fail(
          `Error: this run sends transactions to ${rpcUrl}, which is not an anvil: it changes the REAL stack '${deploymentId}'.`,
          '',
          '       To simulate it first:  --fork <anvil fork url>   (anvil --fork-url <rpc> --port 8556)',
          `       To do it for real:     --real ${deploymentId}`,
          ...(cli.realStack === null ? [] : ['', `       (--real ${cli.realStack} does not name this stack.)`]),
        );
      }
    }
  }

  // A path typed on the command line is relative to the caller's directory; a path written in a config
  // file is relative to that FILE's directory, so an operator folder works wherever it is and whatever
  // directory the command is run from. Resolved here, before _main() chdirs to the package root.
  const configDir = configPath === null ? INVOCATION_DIR : dirname(resolve(configPath));
  const pathOption = (fromCli: string | null, fromConfig: string | undefined): string | null =>
    fromCli !== null ? resolve(fromCli) : fromConfig !== undefined ? resolve(configDir, fromConfig) : null;

  // The live stack, lowest layer first: a previous manifest, then the config file, then the flags.
  // A flag someone typed must never lose to a file, and the manifest is a convenience over typing all
  // of them — so it sits at the bottom. existingSource records which layer won each role, because a
  // sealed address is only auditable if the seal says where it came from.
  const previousManifestPath =
    deployment !== null ? deployment.manifestPath : pathOption(cli.previousManifestPath, cfg.previousManifest);
  const previousManifest =
    previousManifestPath === null ? null : loadPreviousManifest(previousManifestPath, deploymentId, flow.existingRoles);

  const existing: Record<string, string> = {};
  const existingSource: Record<string, string> = {};
  const layer = (source: (role: string) => string, addresses: Readonly<Record<string, string>>): void => {
    for (const [role, address] of Object.entries(addresses)) {
      if (address === '') continue;
      existing[role] = address;
      existingSource[role] = source(role);
    }
  };
  layer(() => 'manifest', previousManifest?.address ?? {});
  layer(() => 'config', cfg.existing ?? {});
  layer(existingFlagFor, cli.existing);

  // --admin is an ADDRESS. When it is not given but an admin signer is — `--admin-account`, or the anvil
  // default — it is read off that signer: the only value that could pass checkAdminAccount anyway. A
  // keystore costs its password here, which is why checkAdminAccount then skips the comparison rather
  // than asking a second time. A multisig admin has no signer, so there it stays mandatory.
  //
  // A read-only stage (verify, status) takes the admin the manifest sealed instead, as it does the
  // deployer, so it never unlocks the admin keystore; before anything is sealed it falls back to the
  // signer. Only for stages that reach the chain: `log` and `report` read local files and never use the
  // admin, so they must not unlock a keystore just to compute it.
  // A simulation's records go to a fresh temporary folder unless one is named: they are not evidence of anything.
  const outDirArg =
    pathOption(cli.outDirArg, cfg.outDir) ??
    (fork === null ? null : join(mkdtempSync(join(tmpdir(), `fhevm-${flow.name}-fork-`)), 'record'));
  if (
    deployment !== null &&
    outDirArg !== null &&
    isInside(canonicalPath(outDirArg), canonicalPath(deployment.stackDir))
  ) {
    fail(
      `Error: the out dir ${outDirArg} is inside the stack folder ${deployment.stackDir}.`,
      '       A record never changes once archived. Work in a folder of your own, outside deployments/,',
      '       and copy it next to the earlier events once the event is final.',
    );
  }
  let adminDerived = false;
  if (admin === '' && flow.readOnlyStages.includes(stage)) {
    admin = readJson<Manifest>(join(resolveOutDir(outDirArg), 'manifest.json'))?.admin ?? '';
  }
  if (admin === '' && adminSigner !== null && flow.needsChain(stage)) {
    admin = signerAddress(adminSigner);
    adminDerived = true;
  }
  if (admin === '' && flow.needsChain(stage)) fail(missing('--admin', 'admin'));

  // A dry run of `all` would be theater: nothing is sent, so stage 2 simulates against a chain where
  // stage 1 never happened, and every later stage reports blocked on a precondition a real run would
  // have satisfied.
  if (cli.dryRun && stage === 'all') {
    fail(
      "Error: --dry-run needs a specific --stage. Simulating 'all' would report every stage",
      '       after the first as blocked, because a dry run sends nothing.',
    );
  }

  return {
    rpcUrl,
    account,
    signer,
    adminSigner,
    admin,
    adminDerived,
    deploymentId,
    adminAccount,
    pauser: cli.pauser ?? cfg.pauser ?? null,
    confirmations: fork !== null ? (cli.confirmations ?? 0) : (cli.confirmations ?? cfg.confirmations ?? 3),
    gasEstimateMultiplier: cli.gasEstimateMultiplier ?? cfg.gasEstimateMultiplier ?? null,
    minBlockOverride: cli.minBlockOverride,
    outDirArg,
    fork,
    stage,
    dryRun: cli.dryRun,
    useFinality: fork !== null ? (cli.useFinality ?? false) : (cli.useFinality ?? cfg.finality ?? true),
    noConfirm: cli.noConfirm,
    requireGitSeal: fork !== null ? false : (cli.requireGitSeal ?? cfg.git ?? true),
    noBuild: cli.noBuild,
    verbose: cli.verbose,
    configPath,

    // Upgrade inputs. Empty for a deploy, which derives every address it needs.
    existing,
    existingSource,
    previousManifest,
    deployment,
    migrationPath: pathOption(cli.migrationPath, cfg.migration),
    previousAbiDir: pathOption(cli.previousAbiDir, cfg.previousAbiDir),
    handles: cli.handles.length > 0 ? cli.handles : (cfg.handles ?? []),
  };
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Resolve the out dir: anywhere on disk, so an operator keeps a deployment in a folder of their own
 * rather than inside this repository. `outDirArg` is already absolute (see resolveOptions); null is
 * the developer default, `create2-deploy/.out`.
 *
 * Forge writes there through a generated config (prepareForgeConfig), not through foundry.toml. The one
 * thing refused is an out dir that CONTAINS the package: forge would be granted write access to the
 * whole source tree, and `compute` clears paths inside the out dir.
 *
 * The path is made CANONICAL, symlinks resolved, before anything uses it. Forge resolves the real path of
 * every file a script touches and compares it with `fs_permissions` as written, so an out dir reached
 * through a symlink (macOS's `/tmp`, which is `/private/tmp`) was granted under one name and refused under
 * the other: "vm.writeFile: the path … is not allowed".
 */
export function resolveOutDir(outDirArg: string | null): string {
  const outDir = canonicalPath(outDirArg ?? join(FS_ROOT, '.out'));
  const records = canonicalPath(RECORDS_DIR);
  if (isInside(outDir, records)) {
    fail(
      `Error: the out dir ${outDir} is inside ${records}, where deployment records are archived.`,
      '       A record never changes once it lands, and a tool run inside one writes scratch into it and',
      '       clears paths there. Run from a folder of your own; to re-verify a record, copy it first.',
    );
  }
  if (isInside(PACKAGE_ROOT, outDir)) {
    fail(
      `Error: the out dir ${outDir} contains the package at ${PACKAGE_ROOT}.`,
      '       Use a dedicated folder for each deployment, e.g. --out-dir ~/fhevm-deployments/arbsepolia/out',
    );
  }
  return outDir;
}

/**
 * `path` with its symlinks resolved, whether or not it exists yet: the deepest existing ancestor goes
 * through `realpathSync`, and the components below it, not created yet, are appended unchanged.
 */
export function canonicalPath(path: string): string {
  const missing: string[] = [];
  let existing = resolve(path);
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) return resolve(path);
    missing.unshift(basename(existing));
    existing = parent;
  }
  return join(realpathSync(existing), ...missing);
}

/**
 * Let forge write to the out dir, wherever it is, WITHOUT editing the repository's foundry.toml.
 *
 * `fs_permissions` is static config and forge ignores it in the environment, so this writes a complete
 * config of its own: forge's own fully resolved one (`forge config`, which also flattens the `extends`
 * chain — forge refuses nested `extends`), plus the out dir in `fs_permissions` and in `allow_paths`
 * (solc must be allowed to import the generated addresses.sol from there), and `cache_path` moved to
 * `<out>/cache`. Forge writes there its build cache and, after every broadcast, a "sensitive" copy of
 * the run (the RPC URL, which can embed an API key): both belong to the deployment, not to the tool
 * checkout. Every forge call then gets `--root <package> --config-path <it>`.
 *
 * Every path in it is written ABSOLUTE, resolved against the package root. Forge resolves the relative
 * paths of a `--config-path` file against that file's directory, not against `--root` — so a relative
 * `libs` or remapping would point into the out dir, and solc would find nothing, and a relative `skip`
 * glob would match nothing, so a source the repository skips would be compiled after all. Absolute paths are what
 * forge computes internally from the original file anyway.
 *
 * The generated file must change NOTHING else, because every CREATE2 address is a hash of the compiled
 * bytecode. So it is not trusted: both configs are resolved again, every path made absolute the same
 * way, and compared — everything but the two permission fields, the cache location and remapping
 * auto-detection (off, the dumped remappings being already resolved), none of which reaches the bytecode
 * except through `remappings`, which is compared. Any difference stops the run before a single build.
 */
export function prepareForgeConfig(ctx: Ctx): void {
  const dir = join(ctx.outDir, '.foundry');
  const path = join(dir, 'foundry.toml');
  const quoted = JSON.stringify(ctx.outDir);
  const cachePath = join(ctx.outDir, 'cache');

  const dumped = captureOrFail('forge', ['config', '--root', PACKAGE_ROOT]);
  // Only [profile.default] and its subtables are rewritten: [fmt], [doc] and the rest have keys of the
  // same names (`out`, ...) that mean something else.
  const sectionEnd = dumped.search(/^\[(?!\[?profile\.default[\].])/m);
  const head = sectionEnd < 0 ? dumped : dumped.slice(0, sectionEnd);
  const tail = sectionEnd < 0 ? '' : dumped.slice(sectionEnd);

  let profile = head.replace(
    new RegExp(`^(${FORGE_PATH_KEYS.join('|')}) = "(.*)"$`, 'gm'),
    (_m: string, key: string, value: string) => `${key} = ${JSON.stringify(_absolutePath(value))}`,
  );
  profile = profile.replace(/^(libs|remappings|skip) = \[([\s\S]*?)\]$/gm, (_m: string, key: string, body: string) => {
    const entries = [...body.matchAll(/"([^"]*)"/g)].map((m: RegExpExecArray) => m[1] ?? '');
    const absolute = entries.map((entry: string) =>
      key === 'remappings' ? _absoluteRemapping(entry) : _absolutePath(entry),
    );
    return `${key} = [${absolute.map((entry: string) => JSON.stringify(entry)).join(', ')}]`;
  });

  profile = profile.replace(/^cache_path = .*$/m, `cache_path = ${JSON.stringify(cachePath)}`);
  // The dumped remappings are already the resolved set. Detecting again from the moved config walks the
  // symlinked node_modules anew and, on some filesystems, finds an extra `@fhevm/=` remapping.
  if (!/^auto_detect_remappings = /m.test(profile)) fail('Error: `forge config` printed no auto_detect_remappings.');
  profile = profile.replace(/^auto_detect_remappings = .*$/m, 'auto_detect_remappings = false');

  const allowPaths = /^allow_paths = \[(.*)\]$/m;
  const inner = allowPaths.exec(profile)?.[1];
  if (inner === undefined) fail('Error: `forge config` printed no single-line allow_paths; cannot extend it.');
  profile = profile.replace(allowPaths, `allow_paths = [${inner.trim() === '' ? quoted : `${inner}, ${quoted}`}]`);

  const toml = `${profile}${tail}\n\n[[profile.default.fs_permissions]]\naccess = true\npath = ${quoted}\n`;
  ensureDir(dir);
  writeFileSync(path, toml);

  const resolved = (args: readonly string[]): Record<string, unknown> =>
    _normalizeForgePaths(
      JSON.parse(captureOrFail('forge', ['config', '--json', '--root', PACKAGE_ROOT, ...args])) as Record<
        string,
        unknown
      >,
    );
  const want = resolved([]);
  const got = resolved(['--config-path', path]);

  const differing = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter(
    (key: string) => !GENERATED_FORGE_KEYS.has(key) && _stableJson(want[key]) !== _stableJson(got[key]),
  );
  if (differing.length > 0) {
    fail(
      `Error: the generated forge config ${path} changes more than the out dir permission:`,
      ...differing.flatMap((key: string) => _describeForgeDifference(key, want[key], got[key])),
      '       Every address depends on the compiled bytecode, so nothing else may differ.',
    );
  }
  const granted = JSON.stringify(got.fs_permissions ?? []).includes(quoted.slice(1, -1));
  if (!granted) fail(`Error: the generated forge config ${path} does not grant write access to ${ctx.outDir}.`);
  if (got.cache_path !== cachePath)
    fail(`Error: the generated forge config ${path} does not move the cache to ${cachePath}.`);

  ctx.forgeArgs = ['--root', PACKAGE_ROOT, '--config-path', path];
}

/**
 * One differing key, both resolved values in full, and for lists what is missing, added or reordered.
 */
function _describeForgeDifference(key: string, want: unknown, got: unknown): string[] {
  const lines = [`         ${key}`];
  if (Array.isArray(want) && Array.isArray(got)) {
    const wantItems = want.map(_stableJson);
    const gotItems = got.map(_stableJson);
    const missing = wantItems.filter((item: string) => !gotItems.includes(item));
    const added = gotItems.filter((item: string) => !wantItems.includes(item));
    lines.push(...missing.map((item: string) => `           - missing: ${item}`));
    lines.push(...added.map((item: string) => `           + added:   ${item}`));
    if (missing.length === 0 && added.length === 0) lines.push('           same entries, different order');
    lines.push(
      '           repository config:',
      ...wantItems.map((item: string, i: number) => `             [${String(i)}] ${item}`),
    );
    lines.push(
      '           generated config:',
      ...gotItems.map((item: string, i: number) => `             [${String(i)}] ${item}`),
    );
  } else {
    lines.push(
      `           repository config: ${_stableJson(want)}`,
      `           generated config:  ${_stableJson(got)}`,
    );
  }
  return lines;
}

/** The keys the generated forge config sets on purpose; none of them reaches the bytecode. */
const GENERATED_FORGE_KEYS: ReadonlySet<string> = new Set([
  'fs_permissions',
  'allow_paths',
  'cache_path',
  'auto_detect_remappings',
]);

/** The single-path keys of a forge profile. `libs` and `remappings` are handled as lists. */
const FORGE_PATH_KEYS: readonly string[] = [
  'src',
  'test',
  'script',
  'out',
  'cache_path',
  'snapshots',
  'broadcast',
  'test_failures_file',
];

/**
 * A forge path, absolute, resolved the way forge resolves the repository's own foundry.toml.
 */
function _absolutePath(value: string): string {
  return resolve(PACKAGE_ROOT, value);
}

/**
 * `[context:]prefix=target` with the target made absolute, keeping its trailing slash.
 */
function _absoluteRemapping(remapping: string): string {
  const eq = remapping.indexOf('=');
  if (eq < 0) return remapping;
  const target = remapping.slice(eq + 1);
  const slash = target.endsWith('/') ? '/' : '';
  return `${remapping.slice(0, eq + 1)}${_absolutePath(target)}${slash}`;
}

/**
 * The same rewriting, applied to `forge config --json` output, so two configs compare by MEANING.
 */
function _normalizeForgePaths(config: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...config };
  for (const key of FORGE_PATH_KEYS) {
    const value = out[key];
    if (typeof value === 'string') out[key] = _absolutePath(value);
  }
  if (Array.isArray(out.libs)) out.libs = out.libs.map((v: unknown) => (typeof v === 'string' ? _absolutePath(v) : v));
  // `skip` holds globs, relative like the rest; a relative one would match nothing once the config moves.
  if (Array.isArray(out.skip)) out.skip = out.skip.map((v: unknown) => (typeof v === 'string' ? _absolutePath(v) : v));
  if (Array.isArray(out.remappings)) {
    out.remappings = out.remappings.map((v: unknown) => (typeof v === 'string' ? _absoluteRemapping(v) : v));
  }
  return out;
}

/**
 * JSON with object keys sorted, so two equal configs always serialize to the same string.
 */
function _stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(_stableJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k: string) => `${JSON.stringify(k)}:${_stableJson(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Does this stage touch the network?
 *
 * `log` and `report` read the journal and nothing else, so they must work with no RPC, no keystore
 * and no foundry installed — which is exactly when you want them: reading back what happened from a
 * machine that cannot reach the chain, or after the deployer key has been put away.
 */

////////////////////////////////////////////////////////////////////////////////

export function buildContext(flow: Flow, opt: Options): Ctx {
  const outDir = resolveOutDir(opt.outDirArg);

  // The deployer key owns ACLOwner — root over the stack — until step F completes. Keystore
  // only. A raw private key is accepted by scripts/deploy.sh for 31337 and is NOT accepted here.
  // "Testnet" is not "throwaway": these stacks are what the js-sdk integration story runs against.
  //
  // Read-only stages take the deployer off the manifest instead, and so never unlock anything. That
  // does make checkOutDirIdentity's deployer comparison vacuous for them — which is the point: that
  // check guards stages that SEND, and there is nothing to protect when nothing is sent.
  let deployer = '';
  if (!flow.needsDeployerKey(opt.stage)) {
    deployer = readJson<Manifest>(join(outDir, 'manifest.json'))?.deployer ?? '';
  }
  if (deployer === '' && flow.needsChain(opt.stage)) {
    deployer = opt.signer === null ? '' : signerAddress(opt.signer);
  }

  return {
    flow,
    opt,
    outDir,
    buildOut: join(outDir, 'build'),
    broadcastDir: join(outDir, 'broadcast'),
    journalPath: join(outDir, 'journal.jsonl'),
    deployer,
    chainId: '',
    useFinality: opt.useFinality,
    stageLabel: '',
    forgeArgs: [],
  };
}

////////////////////////////////////////////////////////////////////////////////

export function manifestPath(ctx: Ctx): string {
  return join(ctx.outDir, 'manifest.json');
}

/**
 * `compute`'s pass-to-pass scratch file. Read only by the next compute pass, never by a later stage.
 */
export function scratchPath(ctx: Ctx): string {
  return join(ctx.outDir, 'pass2.json');
}

/**
 * Delete `compute`'s scratch file, but ONLY once the seal is complete.
 *
 * The last pass carried everything it needed out of the scratch file into the manifest, so a complete
 * manifest makes it dead weight — and a leftover file next to the seal invites someone to commit it or
 * read it as if it meant something. "Complete" is checked rather than assumed: the manifest parses, its
 * address map is non-empty, every entry is an address, the ACL and ACLOwner are there, and every
 * `requiredKeys` top-level field exists. Anything less keeps the scratch file, because a failed seal is
 * exactly when its intermediate values help to diagnose what went wrong.
 */
export function removeScratchIfSealed(ctx: Ctx, requiredKeys: readonly string[] = []): void {
  if (!isCompleteSeal(ctx, requiredKeys)) {
    warn(`keeping ${scratchPath(ctx)}: ${manifestPath(ctx)} is not a complete seal.`);
    return;
  }
  removeIfPresent(scratchPath(ctx));
}

/**
 * Is `manifest.json` a complete seal? It parses, its address map is non-empty, every entry is an address,
 * the ACL and ACLOwner are there, and every `requiredKeys` top-level field exists.
 *
 * What `--stage all` asks before reusing a seal instead of computing one, and what the scratch cleanup
 * asks before deleting pass2.json — one definition, so the two can never disagree.
 */
export function isCompleteSeal(ctx: Ctx, requiredKeys: readonly string[] = []): boolean {
  let manifest: Record<string, unknown> | null = null;
  try {
    manifest = readJson<Record<string, unknown>>(manifestPath(ctx));
  } catch {
    return false;
  }
  if (manifest === null) return false;
  const address = manifest.address;
  if (address === null || typeof address !== 'object' || Array.isArray(address)) return false;
  const map = address as Record<string, unknown>;
  const values = Object.values(map);
  return (
    values.length > 0 &&
    values.every((a: unknown) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a)) &&
    ['ACL_ADDRESS', 'ACL_OWNER'].every((role: string) => role in map) &&
    requiredKeys.every((key: string) => key in manifest)
  );
}

/**
 * The tool checkout's git commit, or null when it is not a git checkout.
 */
export function toolCommit(): string | null {
  const r = capture('git', ['-C', PACKAGE_ROOT, 'rev-parse', 'HEAD']);
  return r.ok && /^[0-9a-f]{40}$/.test(r.stdout) ? r.stdout : null;
}

/**
 * This package's version, `pkg/package.json#version`: `0.<generation>.<patch>`.
 */
export function packageVersion(): string {
  const pkg = readJson<{ readonly version?: unknown }>(join(PACKAGE_ROOT, 'pkg', 'package.json'));
  if (typeof pkg?.version !== 'string') fail(`Error: ${join(PACKAGE_ROOT, 'pkg', 'package.json')} has no version.`);
  return pkg.version;
}

/**
 * `0.14.2` -> `0.14`.
 */
export function majorMinorOf(version: string): string {
  const parts = /^(\d+\.\d+)\.\d+$/.exec(version);
  if (parts?.[1] === undefined) fail(`Error: the package version '${version}' is not MAJOR.MINOR.PATCH.`);
  return parts[1];
}

/** `<seq>-<deploy|upgrade|hotfix>-v<N>.<p>-<YYYY-MM-DD>`: an event folder of `deployments/<chain>/<stack>/`. */
const EVENT_FOLDER = /^\d{2}-(?:deploy|upgrade|hotfix)-v(\d+)\.(\d+)-\d{4}-\d{2}-\d{2}$/;

/** `<seq>-<kind>-v<N>.<p>-<YYYY-MM-DD>`, with its sequence and kind. */
const EVENT_FOLDER_PARTS = /^(\d{2})-(deploy|upgrade|hotfix)-v\d+\.\d+-\d{4}-\d{2}-\d{2}$/;

/** An entry of a stack folder, and what its name says (null: not an event's name). */
type EventFolder = {
  readonly name: string;
  readonly parts: RegExpExecArray | null;
};

type StackEvent = {
  readonly name: string;
  readonly seq: number;
  readonly kind: string;
};

type MinedEntry = JournalEntry & {
  readonly hash: string;
  readonly block: number;
};

/** A mined entry; `order`: its position among the mined entries. */
type MinedTransaction = {
  readonly hash: string;
  readonly block: number;
  readonly order: number;
};

/** The latest event of a stack folder: the live stack, as `--deployment` takes it. */
export type LatestEvent = {
  /** The stack folder, absolute. */
  readonly stackDir: string;
  /** Its name: the stack's deploymentId. */
  readonly stack: string;
  /** The latest event folder's name, e.g. `01-upgrade-v14.1-2026-11-02`. */
  readonly event: string;
  readonly eventDir: string;
  /** What that event was run with: the values `--deployment` supplies (rpcUrl, account, adminAccount, admin). */
  readonly config: ConfigFile;
  /** The admin the event sealed, or null when its manifest has none. */
  readonly admin: string | null;
  /** Its sealed manifest: the previous manifest of the next event. */
  readonly manifestPath: string;
};

/**
 * A stack folder's latest event (the highest sequence), or why there is none to take. Refuses what
 * `fhevm-npm check deployments` would refuse to archive, so the next event can only extend a sound history:
 * a legacy flat record (relocate it first), a folder without its `00-deploy-…`, an event without its config
 * or its sealed manifest.
 */
export function findLatestEvent(stackDir: string): LatestEvent | string {
  if (!existsSync(stackDir) || !statSync(stackDir).isDirectory()) return 'not a folder';
  if (existsSync(join(stackDir, 'deploy.config.json'))) {
    return 'a legacy flat record (deploy.config.json at the top). Relocate it into 00-deploy-v<N>.<p>-<YYYY-MM-DD>/ first';
  }
  const events = readdirSync(stackDir)
    .map((name: string) => ({
      name,
      parts: EVENT_FOLDER_PARTS.exec(name),
    }))
    .filter((entry: EventFolder) => entry.parts !== null && statSync(join(stackDir, entry.name)).isDirectory())
    .map((entry: EventFolder) => ({
      name: entry.name,
      seq: Number(entry.parts?.[1]),
      kind: entry.parts?.[2] ?? '',
    }))
    .sort((a: StackEvent, b: StackEvent) => a.seq - b.seq);
  if (events[0]?.seq !== 0 || events[0].kind !== 'deploy') {
    return 'no 00-deploy-… event folder: a stack folder starts with its deploy';
  }
  const latest = events[events.length - 1] ?? events[0];
  const eventDir = join(stackDir, latest.name);
  const configPath = join(eventDir, `${latest.kind}.config.json`);
  const config = existsSync(configPath) ? readJson<ConfigFile>(configPath) : null;
  if (config === null || typeof config !== 'object') return `${latest.name} has no readable ${latest.kind}.config.json`;
  if (typeof config.outDir !== 'string' || config.outDir === '') return `${latest.name}: its config names no outDir`;
  const sealed = join(resolve(eventDir, config.outDir), 'manifest.json');
  const manifest = existsSync(sealed) ? readJson<Manifest>(sealed) : null;
  if (manifest === null) return `${latest.name} has no sealed manifest at ${sealed}`;
  const picked: ConfigFile = {
    ...(config.rpcUrl === undefined ? {} : { rpcUrl: config.rpcUrl }),
    ...(config.account === undefined ? {} : { account: config.account }),
    ...(config.adminAccount === undefined ? {} : { adminAccount: config.adminAccount }),
    ...(config.admin === undefined ? {} : { admin: config.admin }),
  };
  return {
    stackDir,
    stack: basename(stackDir),
    event: latest.name,
    eventDir,
    config: picked,
    admin: typeof manifest.admin === 'string' ? manifest.admin : null,
    manifestPath: sealed,
  };
}

/**
 * The operator's folder for this event: the config file's folder when there is one, else the out dir's parent.
 * It is the folder that will be archived as the event folder, so the seal's `previous.path` is written relative
 * to it (previousLink) and the event's config is written into it (writeEventConfig) — whatever folder the tool is
 * run from.
 */
export function operatorDir(ctx: Ctx): string {
  return ctx.opt.configPath === null ? dirname(ctx.outDir) : dirname(resolve(ctx.opt.configPath));
}

/**
 * With `--deployment` and no config file, write the event's config into the operator's folder, next to its out
 * dir: the record needs it to be archived (`<kind>.config.json`). The RPC written is the one the stack's latest
 * event was run with, never this invocation's (a fork, or a URL holding a key); `previousManifest` is not
 * written, since `--deployment` already answers it. Not written inside this package (the default out dir is
 * there): that folder is never archived.
 */
export function writeEventConfig(ctx: Ctx): void {
  const latest = ctx.opt.deployment;
  if (latest === null || ctx.opt.configPath !== null) return;
  const folder = operatorDir(ctx);
  const path = join(folder, ctx.flow.defaultConfigName);
  if (existsSync(path)) return;
  if (isInside(folder, PACKAGE_ROOT)) {
    warn(`not writing ${path}: the out dir is inside this package, which is never archived. Pass --out-dir.`);
    return;
  }
  const outDir = relative(folder, ctx.outDir);
  const config = {
    deploymentId: ctx.opt.deploymentId,
    admin: ctx.opt.admin,
    ...(ctx.opt.account === '' ? {} : { account: ctx.opt.account }),
    ...(ctx.opt.adminAccount === null ? {} : { adminAccount: ctx.opt.adminAccount }),
    ...(latest.config.rpcUrl === undefined ? {} : { rpcUrl: latest.config.rpcUrl }),
    outDir: outDir.split('\\').join('/'),
  };
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  say(`  wrote ${path} (the config this event's record is archived with)`);
}

/**
 * The `previous` block of a seal: the record `previousManifestPath` is, by path and by the sha256 of its bytes.
 *
 * The path is written AS THE NEW RECORD WILL BE ARCHIVED: next to the previous one, in the same stack folder, with
 * the out dir at the same place inside its event folder as it is inside the operator's folder (`configDir`). So
 * when the previous manifest sits in an event folder (`<stack>/<event>/<…>/manifest.json`), the path is
 * `../…/<event>/<…>/manifest.json` from the new manifest's folder, whatever folder the operator works in today.
 * Otherwise (a test, a record not archived yet) it is the plain relative path from the out dir.
 */
export function previousLink(previousManifestPath: string, outDir: string, configDir: string | null): RecordLink {
  const bytes = readFileSync(previousManifestPath);
  const before = JSON.parse(bytes.toString('utf8')) as Manifest & { readonly version?: unknown };
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  // The event folder holding the previous manifest, if any, and the manifest's place inside it.
  let eventDir = dirname(resolve(previousManifestPath));
  while (!EVENT_FOLDER.test(basename(eventDir)) && dirname(eventDir) !== eventDir) eventDir = dirname(eventDir);
  const event = EVENT_FOLDER.exec(basename(eventDir));
  const outInside = configDir === null ? null : relative(configDir, outDir);
  let path = relative(outDir, resolve(previousManifestPath));
  if (event !== null && outInside !== null && outInside !== '' && !outInside.startsWith('..')) {
    const depth = outInside.split(/[\\/]/).length;
    path = [
      '..',
      ...Array<string>(depth).fill('..'),
      basename(eventDir),
      relative(eventDir, resolve(previousManifestPath)),
    ]
      .join('/')
      .split('\\')
      .join('/');
  }

  const beforePackage =
    typeof before.packageVersion === 'string'
      ? before.packageVersion
      : event === null
        ? undefined
        : `0.${event[1] ?? ''}.${event[2] ?? ''}`;
  return {
    path,
    sha256,
    deploymentId: before.deploymentId ?? '',
    chainId: before.chainId ?? 0,
    version: typeof before.version === 'string' ? before.version : '',
    ...(beforePackage === undefined ? {} : { packageVersion: beforePackage }),
  };
}

/**
 * Stamp the seal at `compute`: the tool's git commit, the package version, and for an upgrade the record it
 * starts from.
 *
 * The commit lets a later run tell when the checkout has moved: every address is a hash of bytecode this
 * checkout compiled, and another commit can compile other bytecode. `creates` would still catch the drift
 * address by address, but only after a build, and with a message about bytecode rather than about the
 * `git pull` that caused it. The package version and `previous` make the record's place in the stack's
 * history checkable (`fhevm-npm check deployments`).
 */
export function stampSeal(ctx: Ctx, previous: RecordLink | null): void {
  const manifest = readJson<Record<string, unknown>>(manifestPath(ctx));
  if (manifest === null) return;
  const stamped = {
    ...manifest,
    toolCommit: toolCommit(),
    packageVersion: packageVersion(),
    ...(previous === null ? {} : { previous }),
    // A fork simulation's seal says so, and `fhevm-npm check deployments` refuses to archive it.
    ...(ctx.opt.fork === null ? {} : { simulation: { fork: ctx.opt.fork } }),
  };
  writeFileSync(manifestPath(ctx), `${JSON.stringify(stamped, null, 2)}\n`);
}

/** One of the transactions that date a record: its hash, its block, and that block's timestamp (seconds). */
export type EventTx = {
  readonly hash: string;
  readonly block: number;
  readonly blockTimestamp: number;
};

/** `record/event.json`: the transactions that date a record, read from the chain. */
export type EventRecord = {
  readonly kind: 'deploy' | 'upgrade' | 'hotfix' | 'aborted';
  /**
   * What dates the record: a deploy's last transaction, an upgrade's or hotfix's `ACLOwner.upgrade`,
   * an attempt's first.
   */
  readonly defining: EventTx;
  readonly first: EventTx;
  readonly last: EventTx;
};

export type EventRecordParameters = {
  readonly kind: EventRecord['kind'];
  readonly entries: readonly JournalEntry[];
  readonly definingHash: string | null;
  readonly timestampOf: (block: number) => number | null;
};

/**
 * The event record of a journal: its first and last mined transactions, and the defining one. Pure, so it is
 * testable: `timestampOf` reads a block's timestamp. Returns the reason when it cannot be built.
 */
export function eventRecord(params: EventRecordParameters): EventRecord | string {
  const { kind, entries, definingHash, timestampOf } = params;

  const mined = entries
    .filter((entry: JournalEntry): entry is MinedEntry => {
      return entry.status === 'ok' && typeof entry.hash === 'string' && typeof entry.block === 'number';
    })
    .map((entry: MinedEntry, order: number) => ({
      hash: entry.hash,
      block: entry.block,
      order,
    }))
    .sort((a: MinedTransaction, b: MinedTransaction) => (a.block === b.block ? a.order - b.order : a.block - b.block));
  const first = mined[0];
  const last = mined[mined.length - 1];
  if (first === undefined || last === undefined) {
    const seen = entries.map((entry: JournalEntry) => `${entry.status}${entry.block === null ? ' (no block)' : ''}`);
    const counts = [...new Set(seen)].map(
      (label: string) => `${String(seen.filter((x: string) => x === label).length)} ${label}`,
    );
    return `the journal holds no mined transaction (${entries.length === 0 ? 'it is empty' : counts.join(', ')})`;
  }
  let defining = kind === 'deploy' ? last : kind === 'aborted' ? first : undefined;
  if (defining === undefined) {
    const wanted = definingHash?.toLowerCase();
    defining = mined.find((tx: MinedTransaction) => tx.hash.toLowerCase() === wanted);
    if (defining === undefined) {
      return `the defining transaction ${definingHash ?? '(unknown)'} is not in the journal (sent from outside the tool?)`;
    }
  }
  const dated = (tx: { readonly hash: string; readonly block: number }): EventTx | string => {
    const seconds = timestampOf(tx.block);
    return seconds === null
      ? `the node did not return the timestamp of block ${String(tx.block)}`
      : {
          hash: tx.hash,
          block: tx.block,
          blockTimestamp: seconds,
        };
  };
  const [d, f, l] = [dated(defining), dated(first), dated(last)];
  if (typeof d === 'string') return d;
  if (typeof f === 'string') return f;
  if (typeof l === 'string') return l;
  return {
    kind,
    defining: d,
    first: f,
    last: l,
  };
}

/**
 * Write `record/event.json` from the journal and the chain, after the flow's last stage succeeded. When it
 * cannot be built, says why and writes nothing: the record then lacks it, and `check deployments` refuses to
 * archive it, rather than archiving a record dated by guesswork.
 */
export function writeEventRecord(ctx: Ctx, kind: EventRecord['kind'], definingHash: string | null): void {
  const record = eventRecord({
    kind,
    entries: readJournal(ctx),
    definingHash,
    timestampOf: (block: number) => _blockTimestamp(ctx, block),
  });
  const path = join(ctx.outDir, 'event.json');
  if (typeof record === 'string') {
    warn(`not writing ${path}: ${record}.`, '       The record cannot be archived until it exists.');
    return;
  }
  const marked =
    ctx.opt.fork === null
      ? record
      : {
          ...record,
          simulation: { fork: ctx.opt.fork },
        };
  writeFileSync(path, `${JSON.stringify(marked, null, 2)}\n`);
  const day = new Date(record.defining.blockTimestamp * 1000).toISOString().slice(0, 10);
  say(
    `  wrote ${path} (defining transaction ${record.defining.hash}, block ${String(record.defining.block)}, ${day} UTC)`,
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The environment every forge script in this path reads. No script takes a CLI argument.
 *
 * FHEVM_DEPLOYER is an ADDRESS, not a key: the scripts only predict with it and check it against
 * msg.sender, while forge authenticates via --account/--sender. No script here ever holds a key.
 */
export function scriptEnv(ctx: Ctx, extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return {
    FHEVM_VERSION,
    FHEVM_DEPLOYMENT_ID: ctx.opt.deploymentId,
    FHEVM_DEPLOYER: ctx.deployer,
    FHEVM_ADMIN: ctx.opt.admin,
    FHEVM_CONFIRMATIONS: String(ctx.opt.confirmations),
    FHEVM_OUT_DIR: ctx.outDir,
    ...(ctx.opt.pauser !== null && ctx.opt.pauser !== '' ? { FHEVM_PAUSER_0: ctx.opt.pauser } : {}),
    // Redirect forge's own per-run records into the out dir, so a run leaves nothing in the package
    // root and the raw artifacts sit beside the journal distilled from them.
    FOUNDRY_BROADCAST: ctx.broadcastDir,
    ...extra,
  };
}

////////////////////////////////////////////////////////////////////////////////

/**
 * `-vvvv` when --verbose, nothing otherwise.
 *
 * Worth knowing where the traces come from: `forge script` runs the script in its OWN EVM against a
 * fork, fetching state with eth_getCode / eth_getStorageAt and executing locally. A `view` call like
 * ACL.getFHEVMExecutorAddress() therefore never reaches the node as an eth_call, and never appears
 * in anvil's log — it is not a transaction and, mostly, not even a request. forge prints the trace on
 * failure; on success you have to ask.
 */
export function traceArgs(ctx: Ctx): readonly string[] {
  return ctx.opt.verbose ? ['-vvvv'] : [];
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Point the `fhevm-config-X.Y.0/` import prefix at the GENERATED addresses.sol.
 *
 * Every stage after compute's first pass needs this. It is NOT applied globally on purpose: compute
 * pass 1 must build against the committed placeholders, because it is what PRODUCES the generated
 * config, and a global would quietly make pass 1 depend on its own output (or on last run's).
 *
 * Overrides just this one prefix and leaves openzeppelin/forge-std to be discovered as usual, so
 * remappings.txt is never edited and there is no restore-on-failure to get wrong.
 */
export function generatedConfigEnv(ctx: Ctx): NodeJS.ProcessEnv {
  return { FOUNDRY_REMAPPINGS: `${fhevmConfigRemappingPrefix()}=${ctx.outDir}/` };
}

////////////////////////////////////////////////////////////////////////////////

////////////////////////////////////////////////////////////////////////////////

export function checkChainAllowed(ctx: Ctx): void {
  const allowed = loadAllowedChains();
  const match = allowed.find((c: AllowedChain) => c.chainId === ctx.chainId);
  if (match !== undefined) {
    say(`  chain id ${ctx.chainId} allowed: ${match.name}, listed in ${CHAINS_CONFIG_PATH}`);
    return;
  }

  // An anvil is exempt whatever chain id it reports, and that is not a hole in the rule — it is the
  // rule read properly. What the allow-list protects against is BROADCASTING a stack whose KMS keys
  // come from a published mnemonic onto a network other people use. An anvil is a local sandbox: it
  // reaches nothing, so there is nothing to protect. A plain `anvil` starts on 31337, which is
  // excluded from the list for an unrelated reason (it is the nonce path's chain), and requiring
  // `--chain-id 11155111` just to rehearse was friction with no safety behind it.
  //
  // Keyed on `anvil_nodeInfo` rather than on the chain id, so a private chain that simply claims 31337
  // gets no exemption. A mainnet-FORKED anvil does qualify, and should: it reports chain id 1 while
  // still being a sandbox that sends nothing to mainnet.
  if (isAnvil(ctx.opt.rpcUrl)) {
    say(`  chain id ${ctx.chainId} allowed: the node answers anvil_nodeInfo, so it is a local anvil`);
    return;
  }

  fail(
    `Error: chain id ${ctx.chainId} is not in the testnet allow-list, and ${ctx.opt.rpcUrl} is not an anvil.`,
    '       This stack derives its KMS/coprocessor keys from a PUBLISHED mnemonic, so it may only be',
    `       broadcast to a testnet listed in ${CHAINS_CONFIG_PATH}`,
    `       (${allowed.map((c: AllowedChain) => `${c.name} ${c.chainId}`).join(', ')}) or to a local anvil.`,
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Do the arguments of this session match the ones the manifest was sealed with?
 *
 * A deployment spans many invocations, often days apart, and every one of them retypes the whole
 * argument list. The manifest is the record of what the first one decided, so it is also the
 * only thing that can catch the second one from drifting. Four fields, four distinct failures:
 *
 *   wrong chain          --out-dir was not changed when --rpc-url was. The next `compute` would
 *                        reseal over another network's record.
 *   wrong deploymentId   the salts have changed, so this is a DIFFERENT address set that
 *                        happens to be pointed at the same directory. Every read-only stage would
 *                        compute new salts while reading old addresses and report drift on all of them.
 *   wrong deployer       --account points at another key. The deployer is baked into the ACL
 *                        proxy's initcode, so this too is a different address set — but only SOME
 *                        of the 22 move, which is why the symptom is so misleading without this.
 *   wrong admin          moves no address, but silently redirects who ends up with root.
 *
 * In every case the standing stack is unharmed — but its manifest is how it is verified and upgraded
 * for the rest of its life, and overwriting that is the actual loss.
 */
export function checkOutDirIdentity(ctx: Ctx): void {
  const manifest = readJson<Manifest>(manifestPath(ctx));
  if (manifest === null) return;

  if (manifest.chainId !== undefined && String(manifest.chainId) !== ctx.chainId) {
    fail(
      `Error: ${ctx.outDir} holds a manifest sealed for chain ${manifest.chainId}, not ${ctx.chainId}.`,
      `       Use one --out-dir per chain, e.g. --out-dir .out-${ctx.chainId}`,
    );
  }

  if (manifest.deploymentId !== undefined && manifest.deploymentId !== ctx.opt.deploymentId) {
    fail(
      `Error: ${ctx.outDir} belongs to deployment '${manifest.deploymentId}', not '${ctx.opt.deploymentId}'.`,
      '       A different --deployment-id is a different set of salts, so a different',
      '       address set entirely - it needs its own --out-dir.',
      `         --deployment-id ${ctx.opt.deploymentId} --out-dir .out-${ctx.opt.deploymentId}`,
      `       '${manifest.deploymentId}' stays where it is; its stack is untouched and still standing.`,
    );
  }

  // A --account pointed at a different key between sessions. Caught HERE because the failure it
  // otherwise produces is actively misleading: the deployer is baked into the ACL proxy's initcode,
  // so `creates` would stop at ACL_ADDRESS reporting "build drift", blaming the build for what is
  // really a changed key — and only some of them would have moved, since the shared proxies and
  // PauserSet do not reference the deployer at all.
  if (manifest.deployer !== undefined && !sameAddress(manifest.deployer, ctx.deployer)) {
    fail(
      `Error: '${ctx.opt.deploymentId}' was sealed by a different deployer.`,
      `         sealed:            ${manifest.deployer}`,
      `         ${ctx.opt.signer === null ? 'the deployer' : describeSigner(ctx.opt.signer)} resolves to ${ctx.deployer}`,
      '       Every address in this stack derives from the deployer, so this is',
      '       a different address set — not a different way of reaching the same one.',
      '       Use the keystore account that sealed it, or start a new deployment with its own',
      '       --deployment-id and --out-dir.',
    );
  }

  // The admin moves no address, so this is not about the address set — it is about who ends
  // up with root. Step E's predicate is "offered to THIS admin", so a changed --admin would not be
  // seen as already-done: it would offer again, silently redirecting ownership of the whole stack to
  // an address the seal never named.
  if (manifest.admin !== undefined && !sameAddress(manifest.admin, ctx.opt.admin)) {
    fail(
      `Error: '${ctx.opt.deploymentId}' was sealed for a different admin.`,
      `         sealed: ${manifest.admin}`,
      `         --admin ${ctx.opt.admin}`,
      '       Continuing would offer ownership of the ACLOwner - root over the whole stack - to an',
      "       address this deployment's seal never named. Rotating the admin after the run is the",
      "       standing admin's own transferOwnership call, not a re-run with a different --admin.",
    );
  }

  // `compute` itself reseals, so it is the one stage these two must not block: it is how a seal that no
  // longer matches gets replaced, as long as nothing has been sent (it refuses otherwise).
  if (ctx.opt.stage === 'compute') return;

  // The pauser moves no address, but it is who step A' registers — and its predicate is "THIS pauser is
  // registered", so a changed value would quietly register a second one.
  const ZERO = '0x0000000000000000000000000000000000000000';
  if (manifest.pauser0 !== undefined && !sameAddress(manifest.pauser0, ctx.opt.pauser ?? ZERO)) {
    fail(
      `Error: '${ctx.opt.deploymentId}' was sealed with a different pauser.`,
      `         sealed:   ${sameAddress(manifest.pauser0, ZERO) ? '(none)' : manifest.pauser0}`,
      `         --pauser  ${ctx.opt.pauser ?? '(none)'}`,
      '       Restore the sealed value, or reseal with --stage compute if nothing has been sent yet.',
    );
  }

  // The tool moved since the seal. Every address is a hash of the bytecode it compiled.
  const sealedCommit = manifest.toolCommit;
  const currentCommit = toolCommit();
  if (typeof sealedCommit === 'string' && currentCommit !== null && sealedCommit !== currentCommit) {
    const lines = [
      `the tool checkout ${PACKAGE_ROOT} is at ${currentCommit.slice(0, 12)},`,
      `but '${ctx.opt.deploymentId}' was sealed at ${sealedCommit.slice(0, 12)}.`,
      `Check out the sealed commit:  git -C ${PACKAGE_ROOT} checkout ${sealedCommit}`,
      'or, if nothing has been sent yet, reseal with --stage compute and commit the new seal.',
    ];
    const sends =
      ctx.opt.stage === 'all' ||
      ctx.flow.needsDeployerKey(ctx.opt.stage) ||
      ctx.flow.adminSendingStages.includes(ctx.opt.stage);
    // A stage that sends must not run on code the seal was not computed from; a read-only look may.
    if (sends) fail(`Error: ${lines[0] ?? ''}`, ...lines.slice(1).map((line: string) => `       ${line}`));
    warn(...lines);
  }
}

////////////////////////////////////////////////////////////////////////////////

/**
 * `--admin-account` must resolve to `--admin`.
 *
 * The two are not alternatives and one does not override the other. `--admin` is the ADDRESS that
 * gets root: it is sealed into the manifest, read by every script as FHEVM_ADMIN, and needed at
 * compute time — long before any admin key is involved, and in the multisig case,
 * where no admin keystore exists at all. `--admin-account` is only a signing credential for step F.
 *
 * Checked in preflight rather than inside step F, where it lives conceptually, because step F is the
 * LAST stage: a mismatch would otherwise survive compute, the seal, all creates and steps A-E
 * before surfacing, on a run that may have started days earlier.
 */
export function checkAdminAccount(ctx: Ctx): void {
  // Derived from the signer itself (resolveOptions), so comparing would only compare it with itself.
  if (ctx.opt.adminSigner === null || ctx.opt.adminDerived) return;

  const resolved = signerAddress(ctx.opt.adminSigner);
  if (!sameAddress(resolved, ctx.opt.admin)) {
    fail(
      `Error: the admin signer (${describeSigner(ctx.opt.adminSigner)}) resolves to ${resolved},`,
      `       but --admin is ${ctx.opt.admin}.`,
      '       --admin is the address that gets root and is sealed in the manifest; --admin-account',
      '       only signs step F on its behalf. They have to be the same account.',
    );
  }
}

////////////////////////////////////////////////////////////////////////////////

/**
 * `--fork`: say loudly that this is a simulation, and make the fork able to send as an impersonated admin —
 * told to impersonate it, and given ETH when it holds none (a multisig often holds none; on a fork it costs
 * nothing). Nothing here can reach a real chain: resolveOptions accepted the fork only as an anvil.
 */
function _prepareSimulation(ctx: Ctx): void {
  const fork = ctx.opt.fork ?? '';
  say(
    `  SIMULATION (fork) on ${fork}: every transaction goes to that anvil, none to a real chain.`,
    '  Its records are marked `simulation` and are never archived (fhevm-npm check deployments refuses them).',
  );
  const admin = ctx.opt.adminSigner;
  if (admin?.kind !== 'impersonated') return;
  captureOrFail('cast', ['rpc', 'anvil_impersonateAccount', admin.address, '--rpc-url', fork]);
  if (/^0(\.0*)?$/.test(_etherBalance(ctx, admin.address))) {
    captureOrFail('cast', ['rpc', 'anvil_setBalance', admin.address, '0xDE0B6B3A7640000', '--rpc-url', fork]);
  }
  say(`  admin ${admin.address}: impersonated on the fork (no key needed)`);
}

/**
 * Hard gate. A different contract squatting 0x4e59… on some testnet is the one realistic way
 * a fatal mismatch actually fires, and it would produce addresses nothing was compiled for.
 */
export function checkFactory(ctx: Ctx): void {
  const code = capture('cast', ['code', FACTORY, '--rpc-url', ctx.opt.rpcUrl]);
  if (!code.ok || code.stdout === '0x' || code.stdout === '') {
    fail(
      `Error: no CREATE2 factory at ${FACTORY} on chain ${ctx.chainId}.`,
      '       Fallback is the standard presigned deployment, with two conditions this',
      "       script will not hide: funding goes to the factory's one-time EOA",
      '       0x3fAB184622Dc19b6109349B94811493BF2a45362, not to our deployer; and that',
      '       transaction is PRE-EIP-155 legacy, which some chains reject outright. On such',
      '       a chain the canonical factory can never exist and this path is unavailable.',
    );
  }

  const hash = captureOrFail('cast', ['keccak', code.stdout]);
  if (hash !== FACTORY_CODEHASH) {
    fail(
      `Error: factory runtime code hash mismatch at ${FACTORY}.`,
      `         expected ${FACTORY_CODEHASH}`,
      `         observed ${hash}`,
    );
  }
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Does this chain serve the `finalized` tag?
 *
 * Probed once, rather than discovered mid-run: a chain without it would make waitForBlock loop
 * forever on a query that can never be satisfied. Degrades to the depth floor LOUDLY — silently
 * dropping to a weaker guarantee is the failure mode worth avoiding.
 */
export function probeFinality(ctx: Ctx): string {
  if (!ctx.useFinality) return 'disabled (--no-finality)';

  const r = capture('cast', ['block-number', 'finalized', '--rpc-url', ctx.opt.rpcUrl]);
  if (r.ok && r.stdout !== '') return r.stdout;

  ctx.useFinality = false;
  warn(
    "this chain does not serve the 'finalized' tag.",
    `Falling back to a depth of ${ctx.opt.confirmations} blocks between stages, which is a`,
    'heuristic, not a consensus guarantee.',
  );
  return 'unsupported';
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The half of the --previous-manifest cross-check that needs a chain.
 *
 * loadPreviousManifest already refused a manifest from another deployment; this refuses one from
 * another chain. The id alone cannot catch that: the same deploymentId on a testnet and on mainnet is
 * the NORMAL case, and those two stacks have different addresses.
 */
function _checkPreviousManifest(ctx: Ctx): void {
  const previous = ctx.opt.previousManifest;
  if (previous === null) return;

  if (String(previous.chainId) !== ctx.chainId) {
    fail(
      'Error: --previous-manifest was written on a different chain.',
      `         manifest chainId  ${String(previous.chainId)}`,
      `         --rpc-url says    ${ctx.chainId}`,
      '',
      `       ${previous.path}`,
    );
  }
}

/**
 * The --previous-manifest lines of the preflight banner: what it was, and how much of it was used.
 */
function _previousManifestLines(ctx: Ctx): string[] {
  const previous = ctx.opt.previousManifest;
  if (previous === null) return [];
  const supplied = Object.keys(previous.address).length;
  return [
    `  previous         ${previous.path}`,
    `                   chain ${String(previous.chainId)}, id ${previous.deploymentId}, ` +
      `${String(supplied)}/${String(ctx.flow.existingRoles.length)} roles, sealed by ${previous.deployer ?? '-'}`,
  ];
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Quantified before starting rather than discovered at send time.
 *
 * Deploying via the factory pays initcode as CALLDATA (16 gas per non-zero byte), and the
 * implementations of up to ~24 KB runtime each add materially per create. Faucet-funded deployers
 * run dry mid-run. This prints; measuring a real threshold against a fork is still a gap.
 */
export function preflight(ctx: Ctx): void {
  banner('🍖 Preflight');
  if (ctx.opt.fork !== null) _prepareSimulation(ctx);

  prepareForgeConfig(ctx);
  ctx.chainId = captureOrFail('cast', ['chain-id', '--rpc-url', ctx.opt.rpcUrl]);
  checkChainAllowed(ctx);
  _checkPreviousManifest(ctx);
  checkOutDirIdentity(ctx);
  // The admin keystore only matters to a stage that may sign with it; a read-only one must not prompt for it.
  const readOnly = ctx.flow.readOnlyStages.includes(ctx.opt.stage);
  if (
    !readOnly &&
    (ctx.flow.needsDeployerKey(ctx.opt.stage) || ctx.opt.adminAccount !== null || ctx.opt.stage === 'materialize')
  ) {
    checkAdminAccount(ctx);
  }
  checkFactory(ctx);
  if (reconcilesJournal(ctx.opt.stage)) reconcileJournal(ctx);

  const finalized = probeFinality(ctx);
  const balanceEth = _etherBalance(ctx, ctx.deployer);

  // The admin signs a transaction of its own — step F of a deploy, the atomic upgrade — but only at the
  // END of a run. An empty admin key would surface there, after everything else had been sent and waited
  // for, so it is checked here. Only when this tooling signs for it (a multisig pays its own gas), and
  // only for a stage that actually sends as the admin: a read-only look must not fail on it.
  const adminSigner = ctx.opt.adminSigner;
  const adminBalanceEth = adminSigner === null ? null : _etherBalance(ctx, ctx.opt.admin);
  if (adminSigner !== null && adminBalanceEth !== null) {
    const sendsAsAdmin =
      !ctx.opt.dryRun && (ctx.opt.stage === 'all' || ctx.flow.adminSendingStages.includes(ctx.opt.stage));
    if (sendsAsAdmin && /^0(\.0*)?$/.test(adminBalanceEth)) {
      fail(
        `Error: the admin ${ctx.opt.admin} has no ETH on chain ${ctx.chainId}.`,
        `       This run sends a transaction as the admin (${ctx.flow.adminSendingStages.join(', ')}), signed by`,
        `       ${describeSigner(adminSigner)}. Fund it first; nothing has been sent.`,
      );
    }
  }

  say(
    `  chain            ${ctx.chainId}`,
    `  factory          ${FACTORY} (hash pinned, ok)`,
    `  finalized block  ${finalized}`,
    `  deployer         ${ctx.deployer}`,
    `  balance          ${balanceEth} ETH`,
    `  admin            ${ctx.opt.admin}${
      ctx.opt.adminDerived && ctx.opt.adminSigner !== null ? ` (from ${describeSigner(ctx.opt.adminSigner)})` : ''
    }`,
    ...(adminBalanceEth === null ? [] : [`  admin balance    ${adminBalanceEth} ETH`]),
    `  deploymentId     ${ctx.opt.deploymentId} @ v${FHEVM_VERSION}`,
    `  out dir          ${ctx.outDir}`,
    `  config           ${ctx.opt.configPath ?? '(none - all arguments on the command line)'}`,
    ..._previousManifestLines(ctx),
    '',
  );
}

/**
 * An account's balance in ether, as `cast to-unit` prints it (e.g. `0`, `1.5`).
 */
function _etherBalance(ctx: Ctx, address: string): string {
  const wei = captureOrFail('cast', ['balance', address, '--rpc-url', ctx.opt.rpcUrl]);
  return captureOrFail('cast', ['to-unit', wei, 'ether']);
}

////////////////////////////////////////////////////////////////////////////////

////////////////////////////////////////////////////////////////////////////////

export function headBlock(ctx: Ctx): number {
  return Number(captureOrFail('cast', ['block-number', '--rpc-url', ctx.opt.rpcUrl]));
}

////////////////////////////////////////////////////////////////////////////////

export function finalizedBlock(ctx: Ctx): number {
  return Number(captureOrFail('cast', ['block-number', 'finalized', '--rpc-url', ctx.opt.rpcUrl]));
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The newest block this run treats as settled: `finalized` when the chain serves it, otherwise
 * `--confirmations` behind the head. Every chain read that decides something is taken at or before it.
 */
export function settledBlock(ctx: Ctx): number {
  return ctx.useFinality ? finalizedBlock(ctx) : Math.max(0, headBlock(ctx) - ctx.opt.confirmations);
}

/**
 * A block's timestamp in seconds, or null when the node does not answer.
 */
function _blockTimestamp(ctx: Ctx, block: number): number | null {
  const r = capture('cast', ['block', String(block), '--field', 'timestamp', '--rpc-url', ctx.opt.rpcUrl]);
  const ts = Number(r.stdout);
  return r.ok && Number.isFinite(ts) && ts > 0 ? ts : null;
}

/**
 * When the settled block should reach `target`, as `ETA ~11 min (≈23:00)`, or '' when unknown.
 *
 * The settled block trails real time by a roughly constant lag (finality: ~15-20 min on Ethereum; or
 * `confirmations` blocks), so it reaches `target` once the clock has moved on by the time between the
 * two blocks: no block-time guess, the same on every chain. Finality moves in jumps, so this is an
 * estimate within one jump (~6.4 min on Ethereum).
 */
function _settlementEta(targetTs: number | null, settledTs: number | null): string {
  if (targetTs === null || settledTs === null) return '';
  const seconds = targetTs - settledTs;
  if (seconds <= 30) return ', ETA any moment now';
  const at = new Date(Date.now() + seconds * 1000).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `, ETA ~${String(Math.max(1, Math.round(seconds / 60)))} min (≈${at})`;
}

/**
 * How `settledBlock` is computed, for messages: `finalized`, or `N blocks deep`.
 */
export function settlementRule(ctx: Ctx): string {
  return ctx.useFinality ? 'finalized' : `${String(ctx.opt.confirmations)} blocks deep`;
}

/**
 * `--block N`, or nothing for the head (`null`).
 */
function _blockArgs(block: number | null): string[] {
  return block === null ? [] : ['--block', String(block)];
}

/**
 * Does `address` hold code as of `block` (`null`: the head)?
 */
export function hasCodeAt(ctx: Ctx, address: string, block: number | null): boolean {
  const r = capture('cast', ['code', address, ..._blockArgs(block), '--rpc-url', ctx.opt.rpcUrl]);
  return r.ok && r.stdout !== '' && r.stdout !== '0x';
}

export type CallAtParameters = {
  readonly ctx: Ctx;
  readonly to: string;
  readonly sig: string;
  readonly args: readonly string[];
  readonly block: number | null;
};

/**
 * A view call as of `block` (`null`: the head), decoded by cast; null when it reverts.
 */
export function callAt(params: CallAtParameters): string | null {
  const { ctx, to, sig, args, block } = params;

  const r = capture('cast', ['call', to, sig, ...args, ..._blockArgs(block), '--rpc-url', ctx.opt.rpcUrl]);
  return r.ok ? r.stdout.trim() : null;
}

export const ERC1967_IMPLEMENTATION_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/**
 * The ERC-1967 implementation of `proxy` as of `block` (`null`: the head), lower-cased; null if unreadable.
 */
export function implementationAt(ctx: Ctx, proxy: string, block: number | null): string | null {
  const r = capture('cast', [
    'storage',
    proxy,
    ERC1967_IMPLEMENTATION_SLOT,
    ..._blockArgs(block),
    '--rpc-url',
    ctx.opt.rpcUrl,
  ]);
  const word = /0x[0-9a-fA-F]{64}/.exec(r.stdout)?.[0];
  return !r.ok || word === undefined ? null : `0x${word.slice(-40)}`.toLowerCase();
}

/** `<Contract> v<major>.<minor>.<patch>`: what every host contract's `getVersion()` returns. */
const CONTRACT_VERSION = /^(\S+) v(\d+)\.(\d+)\.(\d+)$/;

/**
 * Whether a live `getVersion()` reading is on the same line as `expected`: the same contract, the same
 * `v<major>.<minor>`, any patch. A patch is what a hotfix may bump, and a stack deployed from an earlier patch of
 * the line legitimately reports an older one; a different minor is another line of that contract. A reading that
 * does not parse is never on any line.
 */
export function sameVersionLine(live: string | null, expected: string): boolean {
  const got = live === null ? null : CONTRACT_VERSION.exec(live.trim());
  const want = CONTRACT_VERSION.exec(expected);
  if (got === null || want === null) return false;
  return got[1] === want[1] && got[2] === want[2] && got[3] === want[3];
}

/**
 * `KMSVerifier v0.3.0` -> `KMSVerifier v0.3.x`: a version line, for messages.
 */
export function versionLine(version: string): string {
  const m = CONTRACT_VERSION.exec(version);
  return m === null ? version : `${m[1] ?? ''} v${m[2] ?? ''}.${m[3] ?? ''}.x`;
}

/**
 * What a sealed record says each proxy runs once its event is complete, lower-cased, by role: the
 * `IMPL_<role>` the event deployed or re-pointed it to, else — for a proxy an upgrade left alone — the
 * implementation it found live (`preUpgrade.implementation`). A role the record says nothing about is absent.
 */
export function recordedImplementations(manifest: Readonly<Record<string, unknown>>): Readonly<Record<string, string>> {
  const recorded: Record<string, string> = {};
  const preUpgrade = manifest.preUpgrade;
  const before =
    preUpgrade !== null && typeof preUpgrade === 'object'
      ? (preUpgrade as { readonly implementation?: Readonly<Record<string, unknown>> }).implementation
      : undefined;
  const address = (manifest.address ?? {}) as Readonly<Record<string, unknown>>;
  for (const role of PROXY_ROLES) {
    const implementation = address[`IMPL_${role}`] ?? before?.[role];
    if (typeof implementation === 'string' && /^0x[0-9a-fA-F]{40}$/.test(implementation)) {
      recorded[role] = implementation.toLowerCase();
    }
  }
  return recorded;
}

/**
 * Refuse a live stack that is not the one the previous record describes: every proxy must run exactly the
 * implementation that record sealed. Implementation addresses are CREATE2 hashes of the exact creation code,
 * so this proves the code, which no version string can. A mismatch means an event happened that the record
 * does not show (a hotfix not archived, a hand-made re-point): the record to start from is the latest one.
 */
export function checkRecordedImplementations(ctx: Ctx): void {
  const previous = ctx.opt.previousManifest;
  if (previous === null) return;
  const manifest = readJson<Record<string, unknown>>(previous.path);
  const recorded = manifest === null ? {} : recordedImplementations(manifest);
  if (Object.keys(recorded).length === 0) {
    warn(`${previous.path} records no implementation: the live implementations cannot be checked against it.`);
    return;
  }
  let drift = 0;
  for (const role of PROXY_ROLES) {
    const expected = recorded[role];
    if (expected === undefined) {
      say(`    skip ${pad(role, ROLE_WIDTH)} the record names no implementation for it`);
      continue;
    }
    const live = implementationAt(ctx, ctx.opt.existing[role] ?? '', null);
    if (live === expected) {
      say(`    ok   ${pad(role, ROLE_WIDTH)} runs the recorded implementation ${expected}`);
    } else {
      say(`    FAIL ${pad(role, ROLE_WIDTH)} runs ${live ?? '(unreadable)'}, the record says ${expected}`);
      drift += 1;
    }
  }
  if (drift > 0) {
    fail(
      '',
      `Error: the live stack is not the recorded one: ${String(drift)} proxy(ies) run another implementation than`,
      `       ${previous.path} sealed.`,
      "       An event happened that this record does not show. Start from the stack's LATEST record",
      '       (--deployment <stack folder> takes it), and archive any event that is missing first.',
    );
  }
}

/**
 * One fact a stage needs from the stages before it — "the ACL is owned by the ACLOwner" — as a check
 * that can be asked of any block: `holds(n)` at block n, `holds(null)` at the head.
 */
export type Prerequisite = {
  readonly what: string;
  readonly holds: (block: number | null) => boolean;
};

function _listPrerequisites(prerequisites: readonly Prerequisite[]): string[] {
  const shown = prerequisites.slice(0, 6).map((p: Prerequisite) => `    - ${p.what}`);
  return prerequisites.length > 6 ? [...shown, `    … and ${String(prerequisites.length - 6)} more`] : shown;
}

/**
 * The decision to start a stage, always taken at the SETTLED block — never at the head alone.
 *
 * What a stage reads, a previous stage wrote; if that write is reorged away after the stage has acted
 * on it, the stage acted on a chain that no longer exists. So every prerequisite must hold at the
 * settled block (finalized, or `confirmations` deep):
 *
 *   all hold at the settled block        go now — whatever happened before: a restart, Ctrl-C, another
 *                                        machine. No memory of "where the previous stage ended" is needed
 *   hold at the head, not yet settled    wait, a line a minute, until they are
 *   do not hold even at the head         stop: an earlier stage is not done. The message names what is missing
 *
 * While waiting, every line shows the settled block against the TARGET: the first block at which every
 * pending prerequisite holds, i.e. the block the settled block must reach. It is found once, by bisection
 * between the settled block and the head (a prerequisite, once done, stays done), and found again if a
 * reorg moves it.
 *
 * A dry run never waits: it reports what is not settled yet and goes on, so the simulation still runs.
 * Only the still-pending prerequisites are re-checked while waiting. Returns the settled block used.
 */
export async function awaitPrerequisites(
  ctx: Ctx,
  label: string,
  prerequisites: readonly Prerequisite[],
): Promise<number> {
  let settled = settledBlock(ctx);
  if (prerequisites.length === 0) return settled;
  const rule = settlementRule(ctx);
  let pending = prerequisites.filter((p: Prerequisite) => !p.holds(settled));
  if (pending.length === 0) {
    say(
      `  ✔ ${label}: ${String(prerequisites.length)} prerequisite(s) hold at the settled block ${String(settled)} (${rule})`,
    );
    return settled;
  }

  const missing = pending.filter((p: Prerequisite) => !p.holds(null));
  if (missing.length > 0) {
    fail(
      `Error: ${label} cannot start: not done on chain yet, even at the head:`,
      ..._listPrerequisites(missing),
      '       Run the earlier stages first; --stage status shows where the deployment stands.',
    );
  }

  if (ctx.opt.dryRun) {
    say(
      `  ${label}: ${String(pending.length)} prerequisite(s) are done at the head but not yet settled (${rule}, settled block ${String(settled)}):`,
      ..._listPrerequisites(pending),
      '  A real run would wait for them. The dry run goes on against the head.',
    );
    return settled;
  }

  const settledName = ctx.useFinality ? 'finalized block' : 'settled block';
  let target = _firstBlockWhereAllHold(pending, settled, headBlock(ctx));
  let targetTs = _blockTimestamp(ctx, target);
  const settledTs = new Map<number, number | null>();
  const eta = (): string => {
    if (!settledTs.has(settled)) settledTs.set(settled, _blockTimestamp(ctx, settled));
    return _settlementEta(targetTs, settledTs.get(settled) ?? null);
  };
  say(
    `  waiting for ${String(pending.length)} prerequisite(s) of ${label} to be settled (${rule}):`,
    ..._listPrerequisites(pending),
    `  They are done on chain at block ${String(target)}; the ${settledName} must reach it. This is the reorg safety`,
    '  margin. Nothing is stuck; Ctrl-C is safe here.',
    ...(ctx.useFinality
      ? [
          '  The finalized block moves in jumps, not block by block: on an Ethereum testnet 32 blocks every',
          '  ~6.4 minutes, ~15-20 minutes behind the head. The same number can repeat for several minutes.',
        ]
      : []),
    `  ${settledName} ${String(settled)} → target ${String(target)}: ${String(target - settled)} block(s) to go${eta()}`,
  );
  const beat = heartbeat();
  while (pending.length > 0) {
    await sleep(12_000);
    settled = settledBlock(ctx);
    pending = pending.filter((p: Prerequisite) => !p.holds(settled));
    if (pending.length > 0 && settled >= target) {
      // Settled past the target and still pending: what was at the target is not there any more.
      const gone = pending.filter((p: Prerequisite) => !p.holds(null));
      if (gone.length > 0) {
        fail(
          `Error: ${label}: prerequisite(s) seen at the head are no longer there (reorg?):`,
          ..._listPrerequisites(gone),
          '       Run the earlier stages again; they re-send only what is missing.',
        );
      }
      target = _firstBlockWhereAllHold(pending, settled, headBlock(ctx));
      targetTs = _blockTimestamp(ctx, target);
      say(`  the prerequisites moved to block ${String(target)} (reorg?); waiting for that block instead`);
    }
    if (pending.length > 0 && beat.due()) {
      // Once a minute, also make sure what is pending is still there at all: a reorg can undo it.
      const gone = pending.filter((p: Prerequisite) => !p.holds(null));
      if (gone.length > 0) {
        fail(
          `Error: ${label}: prerequisite(s) seen at the head are no longer there (reorg?):`,
          ..._listPrerequisites(gone),
          '       Run the earlier stages again; they re-send only what is missing.',
        );
      }
      say(
        `  … ${settledName} ${String(settled)} → target ${String(target)}: ${String(target - settled)} block(s) to go${eta()} (waiting ${beat.elapsed()})`,
      );
    }
  }
  say(`  ✔ ${label}: every prerequisite is settled at block ${String(settled)} (${rule})`);
  recordFinality(ctx);
  return settled;
}

/**
 * The first block in (settled, head] at which every prerequisite holds. They do not all hold at
 * `settled` and all hold at the head; a prerequisite, once done, stays done, so this is a bisection.
 */
function _firstBlockWhereAllHold(prerequisites: readonly Prerequisite[], settled: number, head: number): number {
  let lo = settled;
  let hi = head;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (prerequisites.every((p: Prerequisite) => p.holds(mid))) hi = mid;
    else lo = mid;
  }
  return hi;
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Wait until the chain has reached `target`: the manual `--min-block` floor.
 *
 * The reorg safety between stages is NOT here any more: it is awaitPrerequisites, which asks the chain
 * whether what a stage depends on is settled. This only honours an explicit `--min-block`.
 */
export async function waitForBlock(ctx: Ctx, target: number): Promise<void> {
  let head = headBlock(ctx);
  if (head >= target) return;
  say(`  waiting until block ${String(target)} (--min-block; chain head: ${String(head)})`);
  const beat = heartbeat();
  while (head < target) {
    await sleep(4000);
    head = headBlock(ctx);
    if (beat.due()) say(`  … chain head ${String(head)}, ${String(target - head)} block(s) to go (${beat.elapsed()})`);
  }
  say(`  block ${String(target)} reached (chain head: ${String(head)})`);
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Refuse to start while `who` has transactions in flight.
 *
 * Every broadcasting stage is idempotent, and re-running one IS the resume path — the predicates are
 * chain queries, so there is no journal to repair. The one case that is NOT safe is aborting while
 * transactions are still in the mempool: `forge script` simulates against a fork at the head, which
 * does not see them, so a re-run's predicates report "not deployed" for creates about to land. It
 * then re-sends them, and those revert — the canonical factory reverts when CREATE2 returns zero.
 * Wasted gas and a burnt nonce; the ADDRESSES are unharmed, so the next run succeeds.
 *
 * A difference between the pending and latest nonce is exactly "this account has work in flight".
 */
export function requireNoPendingTxs(ctx: Ctx, who: string): void {
  const latest = Number(captureOrFail('cast', ['nonce', who, '--block', 'latest', '--rpc-url', ctx.opt.rpcUrl]));
  const pending = Number(captureOrFail('cast', ['nonce', who, '--block', 'pending', '--rpc-url', ctx.opt.rpcUrl]));
  if (pending === latest) return;

  fail(
    `Error: ${who} has ${pending - latest} transaction(s) in the mempool.`,
    '       Starting now would re-send creates for addresses that are about to have code,',
    '       and those transactions would revert. Nothing is corrupted and no address is',
    '       burnt — wait for them to be mined and run the same command again.',
    '       (`--stage log` shows what this run has sent so far.)',
    `         latest nonce  ${latest}`,
    `         pending nonce ${pending}`,
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Distil forge's broadcast records for one stage's script into the journal.
 *
 * Called whether the stage SUCCEEDED OR NOT — a stage that died halfway is precisely when the record
 * matters, and forge has already written what it managed to send.
 *
 * Invents no facts: forge already records every transaction and receipt, and this flattens them into
 * one append-only stream across stages, tagged with which stage sent what. A transaction forge recorded
 * without a receipt is looked up on chain before it is called `unmined`.
 */
/**
 * The script's file name, as forge files its broadcast records under it (`broadcast/<file>/<chainId>/`): the
 * last path segment, never the folder (`upgrade/FhevmUpgradeCreates.s.sol:…` is filed under
 * `FhevmUpgradeCreates.s.sol`). `?? target` is unreachable in practice — a target is always `File.sol:Contract`
 * — but noUncheckedIndexedAccess types index access as possibly-undefined.
 */
function _scriptFileOf(target: string): string {
  return basename(target.split(':')[0] ?? target);
}

export function recordJournal(ctx: Ctx, target: string): void {
  const fresh = _ingestForgeRuns({
    ctx,
    file: _scriptFileOf(target),
    stage: ctx.stageLabel,
    recovering: false,
  });

  // A reverted transaction is not fatal on this path — a failed create does not burn its address
  // — but it must never scroll past unnoticed. Counted from what was actually appended, so a
  // re-run of a stage that once reverted does not warn about it again.
  const reverted = fresh.filter((r: JournalEntry) => r.status === 'REVERTED').length;
  if (reverted > 0) warn(`${reverted} transaction(s) REVERTED in this stage - see --stage log`);
}

/**
 * Every `run-<time>.json` forge kept for one script, oldest first.
 *
 * Not just `run-latest.json`: that is a copy of the newest run only, so a run that was interrupted and
 * then re-run would otherwise lose the first run's transactions from the journal.
 */
function _forgeRunFiles(ctx: Ctx, file: string): string[] {
  const dir = join(ctx.broadcastDir, file, ctx.chainId);
  if (!existsSync(dir)) return [];
  const time = (name: string): number => Number(name.slice('run-'.length, -'.json'.length));
  return readdirSync(dir)
    .filter((name: string) => /^run-\d+\.json$/.test(name))
    .sort((a: string, b: string) => time(a) - time(b))
    .map((name: string) => join(dir, name));
}

/** A receipt as cast prints it with --json: hex numbers. */
export type ChainReceipt = {
  readonly blockNumber?: string;
  readonly blockHash?: string;
  readonly status?: string;
  readonly gasUsed?: string;
};

/**
 * The receipt of `hash`, or null when the chain has none (pending, dropped, reorged out). Never waits.
 */
function _chainReceipt(ctx: Ctx, hash: string): ChainReceipt | null {
  const r = capture('cast', ['receipt', hash, '--async', '--json', '--rpc-url', ctx.opt.rpcUrl]);
  if (!r.ok) return null;
  try {
    return JSON.parse(r.stdout) as ChainReceipt;
  } catch {
    return null;
  }
}

/**
 * The mined fields of a journal line, from a receipt (or `unmined` without one).
 */
function _minedFields(rc: ChainReceipt | null): Pick<JournalEntry, 'block' | 'blockHash' | 'gasUsed' | 'status'> {
  return {
    block: hexToNumber(rc?.blockNumber),
    blockHash: rc?.blockHash?.toLowerCase() ?? null,
    gasUsed: hexToNumber(rc?.gasUsed),
    status: rc === null ? 'unmined' : rc.status === '0x1' ? 'ok' : 'REVERTED',
  };
}

function _isTxLine(line: JournalLine): line is JournalEntry {
  return line.kind === undefined || line.kind === 'tx';
}

/**
 * The last journal line per transaction hash: the current knowledge about each one.
 */
function _latestByHash(ctx: Ctx): Map<string, JournalEntry> {
  const latest = new Map<string, JournalEntry>();
  for (const line of readJsonl<JournalLine>(ctx.journalPath)) {
    if (_isTxLine(line) && line.hash !== null) latest.set(line.hash, line);
  }
  return latest;
}

type IngestForgeRunsParameters = {
  readonly ctx: Ctx;
  readonly file: string;
  readonly stage: string;
  readonly recovering: boolean;
};

/**
 * Append what forge recorded for `file` that the journal does not already know.
 *
 * A transaction with no hash was planned but never signed — nothing happened, so nothing is recorded. A
 * known transaction is appended again only with news: a receipt for one that was `unmined`, or the block
 * hash an older line lacks.
 */
function _ingestForgeRuns(params: IngestForgeRunsParameters): JournalEntry[] {
  const { ctx, file, stage, recovering } = params;

  const latest = _latestByHash(ctx);
  const out: JournalEntry[] = [];
  for (const path of _forgeRunFiles(ctx, file)) {
    const run = readJson<ForgeRun>(path);
    if (run === null) continue;
    const receipts = run.receipts ?? [];
    for (const tx of run.transactions ?? []) {
      if (tx.hash === null) continue;
      const known = latest.get(tx.hash);
      if (known !== undefined && known.status !== 'unmined' && (known.blockHash ?? null) !== null) continue;
      const fromFile = receipts.find((r: ForgeReceipt) => r.transactionHash === tx.hash);
      const rc = fromFile ?? _chainReceipt(ctx, tx.hash);
      const entry: JournalEntry = {
        kind: 'tx',
        stage: known?.stage ?? stage,
        script: file,
        hash: tx.hash,
        type: tx.transactionType ?? null,
        contract: tx.contractName ?? null,
        address: tx.contractAddress ?? null,
        function: tx.function ?? null,
        from: tx.transaction?.from?.toLowerCase() ?? null,
        nonce: hexToNumber(tx.transaction?.nonce),
        ..._minedFields(rc),
        ...(recovering && known === undefined ? { recovered: 'broadcast-file' as const } : {}),
        ts: run.timestamp ?? null,
      };
      if (known !== undefined && entry.status === 'unmined') continue; // still no news
      out.push(entry);
      latest.set(tx.hash, entry);
    }
  }
  appendJsonl(ctx.journalPath, out);
  return out;
}

export type RecordStageStartParameters = {
  readonly ctx: Ctx;
  readonly script: string;
  readonly from: string;
  readonly nonce: number;
};

/**
 * Record, BEFORE forge starts, who is about to send from which nonce at which block.
 *
 * The one line that survives a kill at any instant: if the run dies after forge sent something but
 * before anything was written, reconcileJournal finds the missing nonces on chain from here.
 */
export function recordStageStart(params: RecordStageStartParameters): void {
  const { ctx, script, from, nonce } = params;

  const anchor: JournalStageStart = {
    kind: 'stage-start',
    stage: ctx.stageLabel,
    script,
    from: from.toLowerCase(),
    nonce,
    head: headBlock(ctx),
    ts: Date.now(),
  };
  appendJsonl(ctx.journalPath, [anchor]);
}

/**
 * Bring the journal up to date with everything that exists, at the start of every run that reaches a
 * node. The journal is an audit trail; this is what makes it complete even after an interruption.
 *
 *   1. forge's broadcast records, every run of every script — a transaction sent before a kill is in
 *      forge's files even when the journal never got the line;
 *   2. older lines without sender, nonce or block hash are completed from the chain;
 *   3. nonces sent after a stage-start anchor but in no record at all are found on chain;
 *   4. finality is recorded for every mined transaction whose block is now settled.
 */
/**
 * Does this stage bring the journal up to date before it runs? Every stage does, except `explorers`: it reads the
 * creates the journal already holds, on a stack that verify passed, and a deployer key that sent anything since
 * would make it scan every block from the event to the head for nothing.
 */
export function reconcilesJournal(stage: string): boolean {
  return stage !== 'explorers';
}

export function reconcileJournal(ctx: Ctx): void {
  if (!existsSync(ctx.journalPath) && !existsSync(ctx.broadcastDir)) return;
  const anchors = readJsonl<JournalLine>(ctx.journalPath).filter(
    (line: JournalLine): line is JournalStageStart => line.kind === 'stage-start',
  );
  const labelFor = (script: string): string =>
    [...anchors].reverse().find((anchor: JournalStageStart) => anchor.script === script)?.stage ?? script;

  if (existsSync(ctx.broadcastDir)) {
    for (const script of readdirSync(ctx.broadcastDir)) {
      const recovered = _ingestForgeRuns({
        ctx,
        file: script,
        stage: labelFor(script),
        recovering: true,
      });
      if (recovered.length > 0)
        say(`  journal: ${String(recovered.length)} line(s) completed from forge's records of ${script}`);
    }
  }
  _completeOldLines(ctx);
  _recoverByNonce(ctx, anchors);
  recordFinality(ctx);
}

/**
 * Lines written before sender, nonce and block hash were recorded: completed once, from the chain.
 */
function _completeOldLines(ctx: Ctx): void {
  const updates: JournalEntry[] = [];
  for (const entry of _latestByHash(ctx).values()) {
    if (entry.hash === null) continue;
    const needsSender = (entry.from ?? null) === null || (entry.nonce ?? null) === null;
    const needsBlockHash = entry.status !== 'unmined' && (entry.blockHash ?? null) === null;
    if (!needsSender && !needsBlockHash) continue;
    const tx = capture('cast', ['tx', entry.hash, '--json', '--rpc-url', ctx.opt.rpcUrl]);
    let from = entry.from ?? null;
    let nonce = entry.nonce ?? null;
    if (tx.ok) {
      try {
        const parsed = JSON.parse(tx.stdout) as {
          readonly from?: string;
          readonly nonce?: string;
        };
        from = parsed.from?.toLowerCase() ?? from;
        nonce = hexToNumber(parsed.nonce) ?? nonce;
      } catch {
        // keep what the line had
      }
    }
    updates.push({
      ...entry,
      kind: 'tx',
      from,
      nonce,
      ..._minedFields(_chainReceipt(ctx, entry.hash)),
    });
  }
  appendJsonl(ctx.journalPath, updates);
  if (updates.length > 0)
    say(`  journal: ${String(updates.length)} older line(s) completed (sender, nonce, block hash)`);
}

/** Blocks scanned at most when looking for unrecorded nonces: far more than any stage takes. */
const NONCE_SCAN_LIMIT = 50_000;

/**
 * Case 3: a transaction was sent, then the run was killed before forge or the journal wrote anything.
 *
 * Its sender and its starting nonce are in a stage-start anchor, so the nonces between the first anchor
 * and the sender's current nonce that no journal line accounts for are exactly the lost ones. There is no
 * standard RPC for "transaction by sender and nonce", so the blocks from the anchor on are scanned —
 * forward, stopping as soon as every missing nonce is found.
 */
function _recoverByNonce(ctx: Ctx, anchors: readonly JournalStageStart[]): void {
  const senders = [...new Set(anchors.map((anchor: JournalStageStart) => anchor.from))];
  for (const sender of senders) {
    const mine = anchors
      .filter((anchor: JournalStageStart) => anchor.from === sender)
      .sort((a: JournalStageStart, b: JournalStageStart) => a.nonce - b.nonce);
    const first = mine[0];
    if (first === undefined) continue;
    const latestNonce = Number(
      captureOrFail('cast', ['nonce', sender, '--block', 'latest', '--rpc-url', ctx.opt.rpcUrl]),
    );
    const accounted = new Set(
      [..._latestByHash(ctx).values()]
        .filter((entry: JournalEntry) => entry.from === sender && entry.status !== 'unmined')
        .map((entry: JournalEntry) => entry.nonce),
    );
    const missing = new Set<number>();
    for (let n = first.nonce; n < latestNonce; n++) if (!accounted.has(n)) missing.add(n);
    if (missing.size === 0) continue;

    const lowest = Math.min(...missing);
    const anchorFor = (nonce: number): JournalStageStart =>
      [...mine].reverse().find((anchor: JournalStageStart) => anchor.nonce <= nonce) ?? first;
    const fromBlock = anchorFor(lowest).head;
    const head = headBlock(ctx);
    say(
      `  journal: ${String(missing.size)} transaction(s) from ${sender} are on chain but in no record`,
      `           (nonces ${[...missing].sort((a: number, b: number) => a - b).join(', ')}); scanning from block ${String(fromBlock)}`,
    );
    const beat = heartbeat();
    const found: JournalEntry[] = [];
    for (let n = fromBlock; n <= head && n < fromBlock + NONCE_SCAN_LIMIT && missing.size > 0; n++) {
      const block = capture('cast', ['block', String(n), '--full', '--json', '--rpc-url', ctx.opt.rpcUrl]);
      if (!block.ok) continue;
      let txs: ReadonlyArray<{
        hash?: string;
        from?: string;
        nonce?: string;
        to?: string | null;
      }> = [];
      try {
        txs = (JSON.parse(block.stdout) as { transactions?: typeof txs }).transactions ?? [];
      } catch {
        continue;
      }
      for (const tx of txs) {
        const nonce = hexToNumber(tx.nonce);
        if (tx.hash === undefined || tx.from?.toLowerCase() !== sender || nonce === null || !missing.has(nonce))
          continue;
        const anchor = anchorFor(nonce);
        found.push({
          kind: 'tx',
          stage: anchor.stage,
          script: anchor.script,
          hash: tx.hash,
          address: tx.to ?? null,
          from: sender,
          nonce,
          ..._minedFields(_chainReceipt(ctx, tx.hash)),
          recovered: 'nonce-scan',
          note: 'found on chain from a stage-start anchor; in no local record',
          ts: Date.now(),
        });
        missing.delete(nonce);
      }
      if (beat.due()) say(`    … scanned up to block ${String(n)} of ${String(head)} (${beat.elapsed()})`);
    }
    appendJsonl(ctx.journalPath, found);
    if (found.length > 0) say(`  journal: recovered ${String(found.length)} transaction(s) from the chain`);
    if (missing.size > 0) {
      warn(
        `nonce(s) ${[...missing].sort((a: number, b: number) => a - b).join(', ')} of ${sender} were not found after block ${String(fromBlock)}.`,
        'They may have been sent by something else than this tool. The journal does not list them.',
      );
    }
  }
}

/**
 * Point 1: record the finality of every mined transaction whose block is now settled.
 *
 * Settled is the chain's `finalized` block, or `confirmations` behind the head with --no-finality. A
 * transaction is recorded final only if the block at its height STILL has the recorded hash; otherwise it
 * was reorged, and its line is re-read from the chain instead (and the operator warned).
 */
export function recordFinality(ctx: Ctx): void {
  const finalized = new Set(
    readJsonl<JournalLine>(ctx.journalPath)
      .filter((line: JournalLine): line is JournalFinalized => line.kind === 'finalized')
      .map((line: JournalFinalized) => line.hash),
  );
  const candidates = [..._latestByHash(ctx).values()].filter(
    (entry: JournalEntry) => entry.hash !== null && entry.status !== 'unmined' && !finalized.has(entry.hash),
  );
  if (candidates.length === 0) return;

  const settled = settledBlock(ctx);
  const rule = ctx.useFinality ? 'finalized' : `${String(ctx.opt.confirmations)} blocks deep`;
  const hashAtHeight = new Map<number, string | null>();
  const canonicalHash = (height: number): string | null => {
    if (!hashAtHeight.has(height)) {
      const r = capture('cast', ['block', String(height), '--field', 'hash', '--rpc-url', ctx.opt.rpcUrl]);
      hashAtHeight.set(height, r.ok ? r.stdout.toLowerCase() : null);
    }
    return hashAtHeight.get(height) ?? null;
  };

  const lines: JournalLine[] = [];
  for (const entry of candidates) {
    const hash = entry.hash;
    const block = entry.block;
    const blockHash = entry.blockHash ?? null;
    if (hash === null || block === null || blockHash === null || block > settled) continue;
    const atHeight = canonicalHash(block);
    if (atHeight === null) continue;
    if (atHeight !== blockHash.toLowerCase()) {
      const reread: JournalEntry = {
        ...entry,
        kind: 'tx',
        ..._minedFields(_chainReceipt(ctx, hash)),
      };
      lines.push(reread);
      warn(
        `reorg: ${hash} is no longer in block ${String(block)}`,
        `(now: ${reread.block === null ? 'not on chain' : `block ${String(reread.block)}`}). The journal is updated.`,
      );
      continue;
    }
    lines.push({
      kind: 'finalized',
      hash,
      block,
      blockHash,
      settledBlock: settled,
      rule,
      ts: Date.now(),
    });
  }
  appendJsonl(ctx.journalPath, lines);
  const finals = lines.filter((line: JournalLine) => line.kind === 'finalized').length;
  if (finals > 0)
    say(`  journal: ${String(finals)} transaction(s) recorded as final (${rule}, settled block ${String(settled)})`);
}

////////////////////////////////////////////////////////////////////////////////

export type RecordObservationParameters = {
  readonly ctx: Ctx;
  readonly stage: string;
  readonly note: string;
  readonly block: number;
};

/**
 * Record something on chain that this script did NOT send.
 *
 * Only step F's polling path uses it: the admin's acceptOwnership() comes from a key we do not hold,
 * so there is no local receipt to distil — but "the deployment finished at block N" is the single
 * most useful line in the whole journal, and omitting it because we were not the sender would be
 * pedantry.
 */
export function recordObservation(params: RecordObservationParameters): void {
  const { ctx, stage, note, block } = params;

  const entry: JournalEntry = {
    kind: 'tx',
    stage,
    observed: true,
    note,
    block,
    hash: null,
    status: 'ok',
  };
  appendJsonl(ctx.journalPath, [entry]);
}

/** A transaction as cast prints it with --json: the fields an observed line records. */
export type ChainTransaction = {
  readonly from?: string;
  readonly nonce?: string;
  readonly to?: string | null;
};

export type ObservedTransactionParameters = {
  readonly stage: string;
  readonly hash: string;
  readonly note: string;
  readonly tx: ChainTransaction | null;
  readonly rc: ChainReceipt | null;
  readonly ts: number;
};

/**
 * The journal line for a transaction this tooling did NOT send but found on chain by its hash: an external
 * admin's step (a multisig, or a key held elsewhere).
 *
 * Unlike recordObservation's line it carries the hash and the receipt's fields, like a line forge's records
 * produce: eventRecord matches the defining transaction by hash, recordFinality finalizes by hash, and
 * `fhevm-npm check deployments` reads each line's (hash, block). A hash-less observation can do none of that,
 * so an upgrade materialized from outside could never get its event.json. Pure: the chain reads are the
 * caller's.
 */
export function observedTransaction(params: ObservedTransactionParameters): JournalEntry {
  const { stage, hash, note, tx, rc, ts } = params;

  return {
    kind: 'tx',
    stage,
    hash: hash.toLowerCase(),
    address: tx?.to?.toLowerCase() ?? null,
    from: tx?.from?.toLowerCase() ?? null,
    nonce: hexToNumber(tx?.nonce),
    ..._minedFields(rc),
    observed: true,
    note,
    ts,
  };
}

export type RecordObservedTransactionParameters = {
  readonly ctx: Ctx;
  readonly stage: string;
  readonly hash: string;
  readonly note: string;
};

/**
 * Record `hash`, a transaction this tooling did not send, once: with its sender, nonce and receipt read off the
 * chain. A journal line that already carries the hash (forge's record of a send, or an earlier observation)
 * counts; a hash-less observation does not, since nothing downstream can use it. Returns whether a line was
 * added; its finality is recorded right away when its block is already settled.
 */
export function recordObservedTransaction(params: RecordObservedTransactionParameters): boolean {
  const { ctx, stage, hash, note } = params;

  const wanted = hash.toLowerCase();
  if ([..._latestByHash(ctx).keys()].some((known: string) => known.toLowerCase() === wanted)) return false;
  let tx: ChainTransaction | null = null;
  const r = capture('cast', ['tx', hash, '--json', '--rpc-url', ctx.opt.rpcUrl]);
  if (r.ok) {
    try {
      tx = JSON.parse(r.stdout) as ChainTransaction;
    } catch {
      // keep what the receipt alone gives
    }
  }
  appendJsonl(ctx.journalPath, [
    observedTransaction({
      stage,
      hash,
      note,
      tx,
      rc: _chainReceipt(ctx, hash),
      ts: Date.now(),
    }),
  ]);
  recordFinality(ctx);
  return true;
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The journal's transactions, one per hash, in the order they were first recorded, with the LAST line's
 * content: a transaction recorded `unmined` and later mined reads as mined.
 *
 * Stage-start anchors and finality records are not transactions and are left out. A line with no hash is
 * kept only when it is an OBSERVATION (step F sent by a multisig): older journals also hold no-hash lines
 * for transactions forge planned but never signed, and those record nothing that happened.
 */
export function readJournal(ctx: Ctx): JournalEntry[] {
  const out: JournalEntry[] = [];
  const position = new Map<string, number>();
  for (const line of readJsonl<JournalLine>(ctx.journalPath)) {
    if (!_isTxLine(line)) continue;
    if (line.hash === null) {
      if (line.observed === true) out.push(line);
      continue;
    }
    const at = position.get(line.hash);
    if (at === undefined) {
      position.set(line.hash, out.length);
      out.push(line);
    } else {
      const first = out[at];
      out[at] = {
        ...first,
        ...line,
        stage: first?.stage ?? line.stage,
      };
    }
  }
  return out;
}

/**
 * Has this deployment sent anything? A transaction with a hash, not a mere stage-start anchor.
 */
export function journalHasSentTx(ctx: Ctx): boolean {
  return readJournal(ctx).some((entry: JournalEntry) => entry.hash !== null);
}

/**
 * The hashes the journal records as final.
 */
export function finalizedHashes(ctx: Ctx): Set<string> {
  return new Set(
    readJsonl<JournalLine>(ctx.journalPath)
      .filter((line: JournalLine): line is JournalFinalized => line.kind === 'finalized')
      .map((line: JournalFinalized) => line.hash),
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * What has been executed. The other half of `--stage status`, which says what remains.
 */
export function showJournal(ctx: Ctx): void {
  const rows = readJournal(ctx);
  if (rows.length === 0) {
    say(`No journal at ${ctx.journalPath} - nothing has been broadcast for this deployment yet.`);
    return;
  }

  const final = finalizedHashes(ctx);
  banner(`📜 Log: ${ctx.journalPath}`);
  say(
    `  ${pad('STAGE', 10)} ${pad('STATUS', 9)} ${pad('BLOCK', 9)} ${pad('FINAL', 6)} ${pad('WHAT', 30)} ADDRESS / TX`,
  );
  for (const r of rows) {
    // WHAT is truncated rather than left to overflow: a full signature would push the address column
    // out of line on one row and not the others.
    const what = r.contract ?? r.function ?? r.note ?? '-';
    const isFinal = r.hash !== null && final.has(r.hash) ? 'yes' : r.status === 'unmined' ? '-' : 'no';
    say(
      `  ${pad(r.stage, 10)} ${pad(r.status, 9)} ${pad(r.block === null ? '-' : String(r.block), 9)} ` +
        `${pad(isFinal, 6)} ${pad(what, 30)} ${r.address ?? r.hash ?? '-'}${r.recovered === undefined ? '' : `  (recovered: ${r.recovered})`}`,
    );
  }

  const reverted = rows.filter((r: JournalEntry) => r.status === 'REVERTED').length;
  const finals = rows.filter((r: JournalEntry) => r.hash !== null && final.has(r.hash)).length;
  say(
    '',
    `  ${rows.length} entries, ${reverted} reverted, ${finals} final`,
    '  FINAL is as of the last run that reached the node; `--stage status` (or any stage) updates it.',
    `  raw forge records: ${ctx.broadcastDir}`,
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * What has been executed for this deployment, step by step, with the transaction that did it.
 *
 * Reads the journal and the manifest, so — like `log` — it needs no network, no keystore and no
 * foundry: this is the view you want when the RPC is down, when the key has been put away, or when
 * someone asks months later what was deployed and when.
 *
 * The three read-only views answer three different questions, and it is worth keeping them apart:
 *
 *   report   which STEPS ran, and which transactions did them        (reads the journal)
 *   log      every transaction in the order it was sent              (reads the journal)
 *   status   what is DONE and what is BLOCKED, right now, and why    (reads the chain)
 *
 * A step can appear more than once. That is not a bug to hide: re-running a stage after a failure is
 * the normal path here, so a report that collapsed the retries would be hiding the interesting
 * part.
 */
export function stageReport(ctx: Ctx): void {
  const manifest = readJson<Manifest>(manifestPath(ctx));
  const rows = readJournal(ctx);
  const final = finalizedHashes(ctx);

  banner(`📋 Report: ${ctx.opt.deploymentId}`);
  if (manifest === null) {
    say(`  no manifest at ${manifestPath(ctx)} - this deployment has not been computed yet.`);
    return;
  }
  say(
    `  chain      ${manifest.chainId ?? '?'}`,
    `  deployer   ${manifest.deployer ?? '?'}`,
    `  admin      ${manifest.admin ?? '?'}`,
    `  sealed     ${manifestPath(ctx)}`,
    '',
    `  ✅  ${pad('compute', 8)} addresses computed and sealed (no transactions)`,
  );

  let executed = 0;
  for (const step of ctx.flow.reportSteps) {
    const entries = rows.filter((r: JournalEntry) => r.stage === step.label);

    // One blank line before every step, so a step and its transactions read as one block rather than
    // as an undifferentiated wall.
    say('');

    // 🍔 rather than ⬜ for "not run": the white square is nearly invisible on a light terminal,
    // which is the opposite of what a status mark is for.
    if (entries.length === 0) {
      say(`  🍔  ${pad(step.label, 8)} ${step.title}`);
      say(`      ${'-'.repeat(RULE_WIDTH)}`);
      say('      <Not yet executed>');
      continue;
    }
    executed++;

    // ❌ means "something in this step reverted", not "this step did not achieve its goal" — those
    // are different questions and only the chain can answer the second one, which is what
    // `--stage status` is for. A revert followed by a successful retry still gets the cross, because
    // the point of the mark is to send you to the lines below it.
    const failed = entries.filter((e: JournalEntry) => e.status === 'REVERTED').length;
    const suffix = failed > 0 ? `  (${failed} reverted)` : '';
    say(`  ${failed > 0 ? '❌' : '✅'}  ${pad(step.label, 8)} ${step.title}${suffix}`);

    say(`      ${'-'.repeat(RULE_WIDTH)}`);
    for (const e of entries) say(`      ${reportTxLine(e, final)}`);
  }

  const reverted = rows.filter((r: JournalEntry) => r.status === 'REVERTED').length;
  say(
    '',
    `  ${executed}/${ctx.flow.reportSteps.length} steps executed, ${rows.length} transactions, ${reverted} reverted`,
    ...(reverted > 0 ? ['  A reverted create does NOT burn its address - re-run the stage.'] : []),
  );

  reportAddresses(manifest);
}

////////////////////////////////////////////////////////////////////////////////

/**
 * The stack's addresses, from the manifest — the report's conclusion.
 *
 * Read from the seal, not the chain, so this works with no network like the rest of `report`. Which
 * also means it says where the stack IS, not that it is there; `--stage verify` answers that.
 *
 * Split three ways because the three groups answer different questions. The host addresses are what
 * a dApp compiles against and what goes in an SDK config. ACL_OWNER is the trust root — whoever owns
 * it can upgrade any of them. The implementations are what those proxies currently run, and are
 * the only group that changes on an upgrade.
 */
export function reportAddresses(manifest: Manifest): void {
  const addr = manifest.address;
  if (addr === undefined) return;

  const line = (role: string): void => {
    const value = addr[role];
    if (value !== undefined) say(`      ${pad(role, ROLE_WIDTH)} ${value}`);
  };

  say('', '  📇  addresses  the deployed stack, as sealed');
  say(`      ${'-'.repeat(RULE_WIDTH)}`);
  for (const role of HOST_ROLES) line(role);

  say('');
  say(`      ${pad('ACL_OWNER', ROLE_WIDTH)} ${addr.ACL_OWNER ?? '-'}   <- trust root, owned by the admin`);

  say('');
  for (const role of Object.keys(addr)
    .filter((k: string) => k.startsWith('IMPL_'))
    .sort())
    line(role);
}

////////////////////////////////////////////////////////////////////////////////

/**
 * One transaction in a report: block, status, hash, and what it did.
 *
 * The hash is printed in full rather than abbreviated, because the point of having it here is to
 * paste it into an explorer. Step F's line has no hash when the admin's transaction was merely
 * observed — see recordObservation — and says so rather than printing a misleading blank.
 */
export function reportTxLine(e: JournalEntry, final: ReadonlySet<string> = new Set()): string {
  const block = e.block === null ? 'unmined' : `block ${e.block}`;
  const what = e.contract ?? e.function ?? e.note ?? '-';
  const hash = e.hash ?? '(no local receipt - sent externally)';
  const isFinal = e.hash !== null && final.has(e.hash) ? 'final' : '';
  return `${pad(block, 15)} ${pad(e.status, 9)} ${pad(isFinal, 6)} ${hash}  ${what}`;
}

////////////////////////////////////////////////////////////////////////////////

/**
 * One broadcasting stage.
 *
 * --sender alongside --account: every script requires msg.sender == FHEVM_DEPLOYER, because the whole
 * address set is a function of the deployer and broadcasting from another account produces
 * creates that land where nothing was compiled for.
 *
 * Step F is sent by the ADMIN, not the deployer — that inversion is what Ownable2Step is for — so
 * account and sender are parameters rather than constants.
 */

////////////////////////////////////////////////////////////////////////////////

/** Below 100% the gas limit is less than the node's own estimate, which is a revert waiting to happen. */
const MIN_GAS_ESTIMATE_MULTIPLIER = 100;

/**
 * `--gas-estimate-multiplier` / `gasEstimateMultiplier`: a whole percentage, at least 100. A digit string is
 * accepted only from the command line (`fromCli`); a config file holds a JSON number.
 */
export function parseGasEstimateMultiplier(value: unknown, source: string, fromCli = true): number {
  const n = fromCli && typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < MIN_GAS_ESTIMATE_MULTIPLIER) {
    fail(
      `Error: ${source} must be a whole percentage of at least ${String(MIN_GAS_ESTIMATE_MULTIPLIER)}, got ${JSON.stringify(value)}.`,
      "       It multiplies the node's gas estimate of each transaction: 130 is forge's default, 200 doubles it.",
    );
  }
  return n;
}

/**
 * How `forge script` takes the gas of each transaction it SENDS: from the node, not from its own simulation.
 *
 * Forge's own simulation runs with the EVM rules of the configured `evm_version` (cancun), which is also the
 * compile target: it fixes the bytecode, so the CREATE2 addresses, and cannot follow the chain's hardforks. Once
 * a chain reprices gas, every limit forge computes is wrong. Sepolia's fork of 2026-10-06 made contract creation
 * about 5x dearer: forge set 7.8M for ProtocolConfig, the node needed 38.2M, and the create reverted out of gas.
 *
 * `--skip-simulation` makes forge ask the node (`eth_estimateGas`) for each transaction instead, with the node's
 * current rules; with `--slow`, right before sending it, after the previous one is mined, so a transaction that
 * depends on an earlier one is estimated against it. The estimate is multiplied by `--gas-estimate-multiplier`
 * (forge's default 130%). What is skipped is only forge's pre-send replay of the batch: the script itself still
 * runs locally first, every `require` included, and a transaction the node cannot estimate (it would revert) is
 * refused before it is sent.
 */
export function forgeSendArgs(gasEstimateMultiplier: number | null): string[] {
  return [
    '--slow',
    '--skip-simulation',
    ...(gasEstimateMultiplier === null ? [] : ['--gas-estimate-multiplier', String(gasEstimateMultiplier)]),
    '--broadcast',
  ];
}

/**
 * Said right before `forge script --broadcast` starts with a keystore signer.
 *
 * forge unlocks the keystore itself, so it asks for the password, on the terminal, before it sends anything.
 * Preflight's `cast wallet address` (resolving the deployer, or the admin) asked once already; that unlocked
 * nothing for forge. Without this line, the prompt is easy to miss: it is one line among forge's output, and
 * when a transcript is kept the heartbeat below prints after it, on the prompt's own line.
 */
export function keystorePromptNotice(account: string): string[] {
  return [
    `  🔑 forge will now ask for the password of keystore '${account}' (it signs this stage's transactions itself;`,
    '     the check above unlocked the keystore only to read its address). Nothing is sent until you type it.',
  ];
}

export type SendProgressLineParameters = {
  readonly elapsed: string;
  readonly sent: number | null;
  readonly mined: number | null;
  readonly keystore: string | null;
};

/**
 * The heartbeat of a send, printed every 30 s while forge runs with its output piped into the transcript (and
 * so shows none of its own progress). `sent` and `mined` count from the stage's start nonce (pending and latest
 * nonce); null when the node did not answer.
 *
 * While nothing is sent it does NOT claim progress: on Sepolia an operator read "forge is still sending: 0
 * mined" for eight minutes, printed over forge's "Enter keystore password:", while forge was waiting for the
 * password. That line says so instead, and, with a keystore signer, starts on a fresh line: the prompt has no
 * newline of its own, and the line would otherwise run on after it. A node that answers `pending` as `latest`
 * shows a sent but unmined first transaction as nothing sent, which is why the line only says "if".
 */
export function sendProgressLine(params: SendProgressLineParameters): string {
  const { elapsed, sent, mined, keystore } = params;

  if (sent === 0) {
    return keystore === null
      ? `  … waiting (${elapsed}): forge has sent nothing yet`
      : `\n  … waiting (${elapsed}): forge has sent nothing yet. If it is asking for the password of keystore '${keystore}', type it.`;
  }
  if (sent === null) return `  … forge is still running (${elapsed}); the node did not answer the sender's nonce`;
  return `  … forge is sending (${elapsed}): ${String(sent)} transaction(s) sent, ${mined === null ? '?' : String(mined)} mined so far`;
}

export type BroadcastParameters = {
  readonly ctx: Ctx;
  readonly target: string;
  readonly signer?: Signer | undefined;
  readonly sender?: string | undefined;
  readonly extraEnv?: NodeJS.ProcessEnv | undefined;
  readonly prerequisites?: readonly Prerequisite[] | undefined;
};

export async function broadcast(params: BroadcastParameters): Promise<void> {
  const { ctx, target, signer, sender, extraEnv, prerequisites = [] } = params;

  const from = sender ?? ctx.deployer;
  const key = signer ?? ctx.opt.signer;
  if (key === null) {
    fail(`Error: stage '${ctx.opt.stage}' sends transactions but no signer was resolved.`);
  }
  const base = [
    'script',
    `${SCRIPT_DIR}/${target}`,
    '--rpc-url',
    ctx.opt.rpcUrl,
    '--out',
    ctx.buildOut,
    ...ctx.forgeArgs,
    ...traceArgs(ctx),
  ];

  // --dry-run: the same script, simulated, sending nothing.
  //
  // `forge script` WITHOUT --broadcast still simulates the whole run against a fork at the head, so
  // every predicate and precondition executes and reverts exactly as it would for real. That makes
  // it a genuine readiness check rather than a separate code path that can drift from the one that
  // matters. Nothing is signed, so --account is dropped and only --sender is passed.
  //
  // It does not WAIT: a dry run's job is to say whether you are ready now, so a too-early run should
  // fail with the Solidity gate's block countdown rather than block for ten minutes.
  if (ctx.opt.dryRun) {
    say('  (dry run: simulating, nothing will be sent)');
    await awaitPrerequisites(ctx, ctx.stageLabel, prerequisites);
    const env = {
      ...scriptEnv(ctx),
      ...generatedConfigEnv(ctx),
      ...extraEnv,
      FHEVM_MIN_BLOCK: String(ctx.opt.minBlockOverride ?? 0),
    };
    const code = await runLogged({
      cmd: 'forge',
      args: [...base, '--sender', from],
      env,
    });
    if (code !== 0) {
      failIfRpcError('the dry run', lastChildOutput(), 'Nothing was sent: a dry run sends nothing.');
      process.exit(code);
    }
    return;
  }

  // The seal gate. No-ops unless this is the first transaction of the deployment; never reached by a dry run,
  // which returned above.
  confirmSealed(ctx);

  // The decision to send: everything this stage depends on must hold at the SETTLED block.
  const settled = await awaitPrerequisites(ctx, ctx.stageLabel, prerequisites);
  if (ctx.opt.minBlockOverride !== null) await waitForBlock(ctx, ctx.opt.minBlockOverride);
  requireNoPendingTxs(ctx, from);

  // The scripts' own floor, kept as a second line of defence: they refuse to run on a chain that is
  // behind the block the prerequisites were checked at.
  const env = {
    ...scriptEnv(ctx),
    ...generatedConfigEnv(ctx),
    ...extraEnv,
    FHEVM_MIN_BLOCK: String(ctx.opt.minBlockOverride ?? settled),
  };

  // --slow: one transaction at a time, waiting for each receipt. The two hard edges (impl₁ before
  // the ACL proxy, impl₃ before the rest) are satisfied by nonce ordering alone, but --slow turns a
  // mid-run failure into "stop here" instead of "the rest also fail in the same block".
  // Each transaction's gas comes from the node, not from forge's simulation: see forgeSendArgs.
  //
  // The exit code is captured rather than thrown, so the journal is written even when the stage
  // dies. A half-finished stage is the case the audit trail exists for.
  // Said before forge starts: it sends one transaction at a time and waits for each receipt, so a stage
  // of 20 transactions on a 12-second chain takes minutes. When its output is piped into a transcript,
  // forge shows none of that progress, so a heartbeat reports the sender's nonce instead.
  say(
    `  sending from ${from}: one transaction at a time, each waiting for its receipt.`,
    '  On a public testnet this takes about one block per transaction.',
  );
  const startNonce = captureOrFail('cast', ['nonce', from, '--block', 'latest', '--rpc-url', ctx.opt.rpcUrl]);
  // Before forge can sign anything: if the run is killed the instant after it sends, this line is what
  // lets the next run find the transaction on chain (reconcileJournal).
  recordStageStart({
    ctx,
    script: _scriptFileOf(target),
    from,
    nonce: Number(startNonce),
  });
  const keystore = key.kind === 'keystore' ? key.account : null;
  if (keystore !== null) say(...keystorePromptNotice(keystore));
  const beat = heartbeat(30_000);
  const code = await runLogged({
    cmd: 'forge',
    args: [...base, ...forgeSignerArgs(key), '--sender', from, ...forgeSendArgs(ctx.opt.gasEstimateMultiplier)],
    env,
    progress: transcriptActive()
      ? () => {
          /**
           * pending: what forge has handed to the node; latest: what is mined. Only the first tells "nothing
           * sent yet" (forge still waiting for its password, or still estimating) from "sent, awaiting a receipt".
           */
          const since = (block: string): number | null => {
            const nonce = capture('cast', ['nonce', from, '--block', block, '--rpc-url', ctx.opt.rpcUrl]).stdout;
            return /^\d+$/.test(nonce) && /^\d+$/.test(startNonce) ? Number(nonce) - Number(startNonce) : null;
          };
          return sendProgressLine({
            elapsed: beat.elapsed(),
            sent: since('pending'),
            mined: since('latest'),
            keystore,
          });
        }
      : undefined,
  });

  recordJournal(ctx, target);
  recordFinality(ctx);
  if (code !== 0) {
    // forge may have sent part of the stage before the RPC failed it: the journal just recorded what.
    failIfRpcError(
      `sending ${_scriptFileOf(target)}`,
      lastChildOutput(),
      'What forge sent before the error is in --stage log; the stage is idempotent, so running it again resumes it.',
    );
    console.error(`  stage failed (forge exit ${code}). What was sent is in --stage log.`);
    process.exit(code);
  }
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Refuse to proceed on an out dir that has no artifacts in it.
 *
 * `--no-build` skips the compile, so this is the only thing standing between "reuse what is there"
 * and "compute addresses from nothing". A missing artifact makes `vm.getCode` return empty, and an
 * empty initcode still hashes to something — it just hashes to the wrong thing, silently.
 *
 * Spot-checks the artifacts every pass reads rather than counting files, so a half-written or
 * partially cleaned out dir fails here rather than three passes later.
 */

////////////////////////////////////////////////////////////////////////////////

export function requireBuiltArtifacts(ctx: Ctx): void {
  const required = [
    'ERC1967Proxy.sol/ERC1967Proxy.json',
    'EmptyUUPSProxyACL.sol/EmptyUUPSProxyACL.json',
    'EmptyUUPSProxy.sol/EmptyUUPSProxy.json',
    'PauserSet.sol/PauserSet.json',
    'ACLOwner.sol/ACLOwner.json',
    'ACL.sol/ACL.json',
  ];
  const missing = required.filter((r: string) => !existsSync(join(ctx.buildOut, r)));
  if (missing.length === 0) return;

  fail(
    `Error: --no-build, but ${ctx.buildOut} is missing ${missing.length} of ${required.length} artifacts:`,
    ...missing.map((m: string) => `         ${m}`),
    '       Run once without --no-build to populate it.',
  );
}

////////////////////////////////////////////////////////////////////////////////

/**
 * Compute the address set — the three-build pipeline.
 *
 * Each pass is: build, then compute. The build comes FIRST every time, because a pass computes an
 * address by hashing bytecode, and that bytecode has to already contain whatever the previous pass
 * worked out.
 *
 *   pass 1   build, then compute the ACL address and write it into addresses.sol
 *   pass 2   rebuild (contracts now hold the real ACL address), then compute every other address
 *   pass 3   rebuild (implementations now hold every address), check nothing moved, seal
 *
 * An address depends on the bytecode, and the bytecode contains addresses. forge cannot recompile
 * itself mid-run, which is why this stage is here and not in Solidity.
 */

////////////////////////////////////////////////////////////////////////////////

export function confirmSealed(ctx: Ctx): void {
  if (ctx.opt.noConfirm) return;

  // Fires on the CONDITION — "this deployment has never sent a transaction" — rather than on how the
  // run was invoked. It used to hang off the `--stage all` branch, which meant the manual path, the
  // one a real deployment actually uses, was never asked at all. An empty journal is the same signal
  // `compute` uses to decide whether recomputing is still safe.
  if (journalHasSentTx(ctx)) return;

  // `--no-git` / `"git": false` — this deployment does not need a committed seal at all.
  //
  // NOT the same claim as --no-confirm, which asserts the seal HAS been pushed and stays silent.
  // This one says the seal does not matter here, and warns every time, because it is a real loss:
  // without it a failed create cannot be retried at the same address, so a half-finished stack is
  // unfinishable. Legitimate for a throwaway rehearsal, wrong for anything standing.
  if (!ctx.opt.requireGitSeal) {
    warn(
      'no git seal for this deployment (--no-git).',
      'If a stage fails midway there is no committed record of the init-code hashes,',
      'and this stack cannot be resumed. Fine for a rehearsal.',
    );
    return;
  }

  const state = gitSealState(ctx.outDir, ['manifest.json', 'addresses.sol']);
  if (state.ok) {
    say(`  seal: ${state.detail}`);
    return;
  }

  // Relative to the directory the command was launched from — not the package root _main() chdir'd to —
  // so the lines below can be pasted straight into that shell.
  const fromLaunch = relative(INVOCATION_DIR, ctx.outDir);
  const dir = fromLaunch === '' ? '.' : fromLaunch;
  fail(
    '',
    `Error: the seal is not safely in git: ${state.reason}.`,
    '',
    '       Nothing has been sent. Before the FIRST transaction the seal must be committed (and pushed,',
    '       when the branch has an upstream): the addresses ARE the init-code hashes, so retrying a failed',
    '       create needs the byte-exact ones. Lose the seal and a half-finished stack cannot be finished.',
    '',
    `         git add -f ${dir}/manifest.json ${dir}/addresses.sol`,
    `         git commit -m "seal: ${ctx.opt.deploymentId}"`,
    '         git push        # only if the branch has an upstream',
    '',
    '       Then run the same command again.',
  );
}

/**
 * Where the seal stands in git, checked rather than asked.
 *
 * Committed means: both files are in HEAD and identical to it. Pushed is required only when the branch
 * HAS an upstream; then the last commit touching them must be an ancestor of it. A local-only repository
 * is accepted as is. Not a git repository at all is refused: the seal would then live in one copy.
 */
export function gitSealState(
  dir: string,
  files: readonly string[],
):
  | {
      readonly ok: true;
      readonly detail: string;
    }
  | {
      readonly ok: false;
      readonly reason: string;
    } {
  const git = (...args: string[]) => capture('git', ['-C', dir, ...args]);
  if (!git('rev-parse', '--show-toplevel').ok)
    return {
      ok: false,
      reason: `${dir} is not inside a git repository`,
    };
  for (const file of files) {
    if (!git('cat-file', '-e', `HEAD:./${file}`).ok)
      return {
        ok: false,
        reason: `${file} is not committed`,
      };
    if (!git('diff', '--quiet', 'HEAD', '--', file).ok) {
      return {
        ok: false,
        reason: `${file} has changed since it was committed`,
      };
    }
  }
  const last = git('log', '-1', '--format=%H', '--', ...files).stdout;
  const short = last.slice(0, 12);
  const upstream = git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}');
  if (!upstream.ok)
    return {
      ok: true,
      detail: `committed in ${short} (no upstream branch, nothing to push to)`,
    };
  if (!git('merge-base', '--is-ancestor', last, '@{u}').ok) {
    return {
      ok: false,
      reason: `the commit with the seal (${short}) is not pushed to ${upstream.stdout}`,
    };
  }
  return {
    ok: true,
    detail: `committed in ${short} and pushed to ${upstream.stdout}`,
  };
}

////////////////////////////////////////////////////////////////////////////////
