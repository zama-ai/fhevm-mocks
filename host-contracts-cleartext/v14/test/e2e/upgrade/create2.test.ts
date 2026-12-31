// The CREATE2 path, end to end, across a generation boundary: a fresh anvil, a `<vN-1>` stack deployed by
// `<vN-1>`'s own `create2-deploy` coordinator, then `<vN>`'s coordinator upgrading it in place.
//
// Run: npm run test:upgrade
//
// ## Why this exists separately from test/ts/upgrade/library.test.ts
//
// That test drives the same migration through the TypeScript library — `deploy()` then `updateV13ToV14()`
// — from inside one Node process. This drives it through the OPERATOR-FACING path: two CLI coordinators,
// each spawning `forge script`, each broadcasting real transactions and sealing a manifest. The two share
// no code, which is the point. The library path can be correct while the CREATE2 path is broken, and the
// CREATE2 path is the one an operator actually runs against a testnet.
//
// It also exercises the thing neither unit tests nor the library e2e can: that the seven implementations
// `<vN>`'s `compute` predicts land beside the eleven live addresses it was handed, and that a `materialize`
// built from a sealed manifest lands on a stack that was deployed by a different package, at a different
// version, in a different process.
//
// ## Deliberately NOT in the fast lane
//
// `test:templates:run` globs `test/*.test.ts`, one level deep, so living in `test/e2e/` keeps this out of
// it. Two forge builds and a full deploy do not belong in a lane meant to run in seconds.
//
// ## Skips rather than fails when a prerequisite is missing
//
// Same policy as `internal/upgrade/runUpgradeE2e.ts`, for the same reason: `anvil`/`forge` may be absent, the
// sibling `<vN-1>` package may not be checked out, and neither is a defect in this package. Every skip names
// what is missing and how to get it. The one thing a skip must never do is look like a pass — each is
// reported by the test runner as a skip, with its reason.

import type { TestContext } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve as resolvePath } from 'node:path';
import test from 'node:test';
import { Contract, HDNodeWallet, Interface, JsonRpcProvider } from 'ethers';
import { PACKAGE_ROOT_ABS_PATH } from '../../../internal/constants.ts';
import { assertStampedRecord, sealedManifest } from '../record.ts';
import { testPort } from '../../../internal/testPorts.ts';

/**
 * The previous generation's DIRECTORY — for work that is not an import: running its scripts as child
 * processes, and cleaning its build output. Declared here because this file is its only caller, and
 * both go when the pair rotates.
 *
 * TypeScript that merely wants `<vN-1>`'s code must NOT come through here. `<vN-1>` is a workspace member, so
 * it is imported like any dependency — `@fhevm/host-contracts-cleartext-v13-dev/pkg/ts/index.ts`,
 * resolved through the link npm created, with types and go-to-definition intact. The upgrade e2e used
 * to build `<vN-1>`, pack it and extract it under an alias in `test/ts/node_modules` purely to get an
 * importable copy; a workspace link does that already, and the whole apparatus is gone.
 *
 * A tarball is for testing the PUBLISH CONTRACT — `files` omissions, undeclared deps, stale output —
 * and it is worth its cost only when the packed artifact is what is on trial. Using one to obtain a
 * sibling's source code buys nothing and pays a build, a pack and an install for it.
 */
const PREVIOUS_GENERATION_DIR_ABS_PATH = join(PACKAGE_ROOT_ABS_PATH, '..', 'v13');

/** `<vN>`'s upgrade entry point. */
const UPGRADE_CLI = join(PACKAGE_ROOT_ABS_PATH, 'create2-deploy', 'upgrade', 'upgrade-cli');

////////////////////////////////////////////////////////////////////////////////
// Configuration
////////////////////////////////////////////////////////////////////////////////

/**
 * A port well away from 8545.
 *
 * Not a detail: a developer very often has a stack on the default port, and a test that quietly deployed
 * onto it would both corrupt that stack and pass. The port is also checked for occupancy before anvil is
 * started, so a collision is a named skip rather than a confusing deploy failure.
 */
const PORT = testPort('create2-upgrade');
const RPC_URL = `http://127.0.0.1:${PORT}`;

/**
 * A dedicated out-dir per generation, so a run never touches the `.out-anvil` a developer's manual
 * rehearsal uses. `.out-*` is gitignored in both generations; `.test-*` (the file below) in this one.
 *
 * The two coordinators read `--out-dir` differently, which is why the calls below differ:
 *
 *   `<vN-1>`  relative to the caller's directory too, but run from its `create2-deploy/`, so a BARE name lands
 *             there (its foundry.toml grants forge write access to exactly that folder).
 *   `<vN>`    any path, relative to the caller's directory. Passed ABSOLUTE here (outDirAbs), so it lands in
 *             `create2-deploy/` like `<vN-1>`'s and is cleaned up the same way.
 */
const OUT_DIR_ARG = '.out-test-create2-e2e';
const NEGATIVE_OUT_DIR_ARG = '.out-test-create2-e2e-negative';
const WRONG_MIGRATION_FILE = '.test-create2-e2e-wrong-migration.json';

/**
 * Where that lands on disk, for reading the manifest and for cleanup.
 */
function _outDirAbs(packageRoot: string, outDir = OUT_DIR_ARG): string {
  return join(packageRoot, 'create2-deploy', outDir);
}

/** Distinct from the GUIDE's `anvil-rehearsal`, so a developer's manual rehearsal state is never reused. */
const DEPLOYMENT_ID = 'create2-e2e';

////////////////////////////////////////////////////////////////////////////////
// Prerequisites
////////////////////////////////////////////////////////////////////////////////

function _haveBinary(name: string): boolean {
  return spawnSync(name, ['--version'], { stdio: 'ignore' }).status === 0;
}

/** Why this whole test cannot run, or undefined. `undefined` rather than `null` is what `test`'s `skip`
 *  option accepts, and passing the reason straight through is what makes the runner print it. */
function _blockedReason(): string | undefined {
  for (const bin of ['anvil', 'forge'] as const) {
    if (!_haveBinary(bin)) return `${bin} not found — install foundry (https://getfoundry.sh)`;
  }
  if (!existsSync(join(PREVIOUS_GENERATION_DIR_ABS_PATH, 'create2-deploy', 'deploy-cli'))) {
    return `the sibling v13 package has no create2-deploy coordinator at ${PREVIOUS_GENERATION_DIR_ABS_PATH}`;
  }
  return undefined;
}

////////////////////////////////////////////////////////////////////////////////
// Harness
////////////////////////////////////////////////////////////////////////////////

async function _portIsOpen(): Promise<boolean> {
  try {
    await fetch(RPC_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      }),
      signal: AbortSignal.timeout(500),
    });
    return true;
  } catch {
    return false;
  }
}

async function _waitForNode(deadlineMs: number): Promise<void> {
  const until = Date.now() + deadlineMs;
  while (Date.now() < until) {
    if (await _portIsOpen()) return;
    await new Promise<void>((r: () => void) => setTimeout(r, 200));
  }
  throw new Error(`anvil did not answer on ${RPC_URL} within ${deadlineMs}ms`);
}

/**
 * Runs a coordinator and returns its combined output.
 *
 * Output is captured rather than inherited so a failure can be quoted INTO the assertion message. A
 * coordinator prints a long preflight; "exit code 1" on its own would send the reader hunting through
 * scrollback for the line that mattered.
 */

////////////////////////////////////////////////////////////////////////////////
// Progress
////////////////////////////////////////////////////////////////////////////////

// The coordinator runs for a minute or more with two forge builds inside it. Its output is streamed as it
// happens, so the run is never silent, and each phase is announced first — the reporter's own tick only
// appears when a subtest ends. CREATE2_E2E_QUIET=1 keeps the streaming out of a CI log.

const QUIET = process.env.CREATE2_E2E_QUIET === '1';
const STARTED_AT = Date.now();

function _announce(n: number, total: number, what: string): void {
  const elapsed = ((Date.now() - STARTED_AT) / 1000).toFixed(0);
  process.stderr.write(`\n[${String(n)}/${String(total)}] ${what}  (+${elapsed}s)\n`);
}

function _note(what: string): void {
  process.stderr.write(`    ${what}\n`);
}

type CoordinatorRun = {
  readonly ok: boolean;
  readonly output: string;
};

/**
 * Runs a coordinator, streaming its output live AND capturing it, so the operator sees progress and a
 * failure can still be quoted into the assertion.
 *
 * The coordinators use anvil's public mnemonic when they detect anvil (via anvil_nodeInfo), so no
 * keystore and no password prompt. FHEVM_* env is left untouched: the config file carries everything.
 */
function _runCoordinator(cwd: string, command: string, args: readonly string[]): Promise<CoordinatorRun> {
  return new Promise((resolve: (run: CoordinatorRun) => void) => {
    const child = spawn(command, args, {
      cwd,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const onData = (chunk: Buffer): void => {
      const text = chunk.toString();
      output += text;
      if (!QUIET) process.stderr.write(text.replace(/\n(?!$)/g, '\n    │ ').replace(/^/, '    │ '));
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    // eslint-disable-next-line fhevm-devex/no-null-type -- the type of Node: null when a signal ended the process
    child.on('close', (code: number | null) => {
      resolve({
        ok: code === 0,
        output,
      });
    });
  });
}

const STEPS = 11;

/**
 * `.address.<ROLE>` out of a sealed manifest.
 */
function _manifestAddresses(packageRoot: string): Readonly<Record<string, string>> {
  const path = join(_outDirAbs(packageRoot), 'manifest.json');
  assert.ok(existsSync(path), `no manifest sealed at ${path}`);
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { address?: Record<string, string> };
  const addresses = parsed.address;
  assert.ok(addresses, `manifest at ${path} has no "address" object`);
  return addresses;
}

/**
 * `CONTRACT_VERSIONS` read as TEXT from a generation's generated `pkg/ts/versions.ts`.
 *
 * Text rather than an import for two reasons. `test/tsconfig.json` sets `rootDir: ".."`, so nothing here
 * may import from the sibling generation at all — and reading the generated file is the stronger check
 * anyway: it asserts against what the build actually produced rather than against whatever a compiled
 * copy in this process happens to hold.
 */
function _contractVersions(packageRoot: string): Readonly<Record<string, string>> {
  const path = join(packageRoot, 'pkg', 'ts', 'versions.ts');
  assert.ok(existsSync(path), `no generated versions table at ${path} — run: make generate`);
  const src = readFileSync(path, 'utf8');
  const out: Record<string, string> = {};
  for (const [, key, value] of src.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*): '([^']+)',$/gm)) {
    if (key === undefined || value === undefined) continue;
    out[key] = value;
  }
  assert.ok(Object.keys(out).length >= 5, `parsed only ${Object.keys(out).length} versions from ${path}`);
  return out;
}

/**
 * A contract as a plain typed object.
 *
 * ethers' `Contract` exposes methods through a proxy, so every call site would otherwise need a non-null
 * assertion that the linter forbids — and rightly: `contract.owner!()` asserts something the type system
 * genuinely does not know. Casting once, here, to the shape the ABI describes puts the claim in one place
 * where the ABI sits beside it.
 */
function _view<T>(address: string, abi: readonly string[], provider: JsonRpcProvider): T {
  return new Contract(address, abi, provider) as unknown as T;
}

type VersionedView = { getVersion(): Promise<string> };
type OwnableView = {
  owner(): Promise<string>;
  pendingOwner(): Promise<string>;
};
type AclView = OwnableView & {
  getPauserSetAddress(): Promise<string>;
  IS_CLEARTEXT(): Promise<boolean>;
  CLEARTEXT_PROTOCOL_VERSION(): Promise<bigint>;
};
type PauserSetView = { isPauser(account: string): Promise<boolean> };
type TrivialEncryptWriter = {
  // eslint-disable-next-line fhevm-devex/no-null-type -- the type of ethers
  trivialEncrypt(pt: bigint, toType: number): Promise<{ wait(): Promise<{ logs: readonly unknown[] } | null> }>;
};

const VERSIONED_ABI = ['function getVersion() view returns (string)'];
const OWNABLE_ABI = ['function owner() view returns (address)', 'function pendingOwner() view returns (address)'];
const ACL_ABI = [
  ...OWNABLE_ABI,
  'function getPauserSetAddress() view returns (address)',
  // Only `CleartextACL` answers these; the upstream `ACL` has no such selectors.
  'function IS_CLEARTEXT() view returns (bool)',
  'function CLEARTEXT_PROTOCOL_VERSION() view returns (uint256)',
];
const PAUSER_SET_ABI = ['function isPauser(address) view returns (bool)'];
const TRIVIAL_ENCRYPT_ABI = [
  'function trivialEncrypt(uint256,uint8) returns (bytes32)',
  'event TrivialEncrypt(address indexed caller,uint256 pt,uint8 toType,bytes32 result)',
];

const ZERO = `0x${'0'.repeat(40)}`;

/**
 * One role out of a manifest, validated.
 *
 * Folds the "is it there" and "does it look like an address" checks into the read itself. A role that is
 * absent would otherwise flow onward as `undefined` and be reported by whatever call happened to use it,
 * which is a long way from the manifest that failed to seal it.
 */
function _addressOf(manifest: Readonly<Record<string, string>>, role: string): string {
  const a = manifest[role];
  assert.ok(a !== undefined && /^0x[0-9a-fA-F]{40}$/.test(a), `manifest has no usable ${role}`);
  return a;
}

async function _versionOf(provider: JsonRpcProvider, address: string): Promise<string> {
  return await _view<VersionedView>(address, VERSIONED_ABI, provider).getVersion();
}

/**
 * A generation's version table, keyed the way `CONTRACT_VERSIONS` keys it.
 */
function _expectVersion(table: Readonly<Record<string, string>>, key: string): string {
  const want = table[key];
  assert.ok(want !== undefined, `the generated versions table has no "${key}"`);
  return want;
}

////////////////////////////////////////////////////////////////////////////////
// The test
////////////////////////////////////////////////////////////////////////////////

/** The eleven live roles `<vN>`'s upgrade is handed as arguments. */
const LIVE_ROLES = [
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
  'ACL_OWNER',
] as const;

/**
 * `--acl 0x… --fhevm-executor 0x… …` — the eleven live addresses as the upgrade's arguments.
 *
 * The flag is DERIVED from the role name rather than copied from `common.ts`'s `EXISTING_FLAGS`: drop a
 * trailing `_ADDRESS`, lowercase, and turn `_` into `-`. That rule reproduces all eleven exactly, including
 * `ACL_OWNER` -> `--acl-owner`, which has no `_ADDRESS` to drop.
 *
 * Derived rather than imported because `test/tsconfig.json` does not include `create2-deploy/` — and
 * derived rather than listed because a second list of flags is a second thing to update. If the
 * coordinator ever renames one, it rejects the unknown flag and this test fails loudly, which is the
 * behaviour a hand-copied list would not have.
 */
function _existingAddressArgs(manifest: Readonly<Record<string, string>>): string[] {
  return LIVE_ROLES.flatMap((role: (typeof LIVE_ROLES)[number]) => [
    `--${role
      .replace(/_ADDRESS$/, '')
      .toLowerCase()
      .replaceAll('_', '-')}`,
    _addressOf(manifest, role),
  ]);
}

void test(
  'create2-deploy: fresh anvil, v13 stack, then the v14 upgrade',
  { skip: _blockedReason() },
  // eslint-disable-next-line max-lines-per-function
  async (t: TestContext) => {
    if (await _portIsOpen()) {
      t.skip(`something is already listening on ${RPC_URL} — refusing to deploy onto it`);
      return;
    }

    const v13Root = PREVIOUS_GENERATION_DIR_ABS_PATH;
    const v14Root = PACKAGE_ROOT_ABS_PATH;

    // anvil's DEFAULT mnemonic on purpose: it is `test test … junk`, whose accounts 0 and 1 are what both
    // coordinators fall back to when they detect anvil. Passing our own would bypass that fallback, which is
    // the path an operator rehearsing without a keystore actually uses.
    let node: ChildProcess | undefined;
    let provider: JsonRpcProvider | undefined;

    /**
     * Why anvil is gone, or undefined while it is running.
     *
     * A coordinator that outlives its node reports the loss as `Connection refused` from deep inside forge's
     * output, which reads as a deploy bug. Recording the exit here lets the assertion name the real cause.
     */
    let nodeGone: string | undefined;

    const killNode = (): void => {
      if (node?.exitCode === null && node.signalCode === null) {
        node.kill('SIGTERM');
      }
    };

    try {
      _announce(1, STEPS, `start a fresh anvil on ${RPC_URL}`);
      node = spawn('anvil', ['--silent', '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
      // eslint-disable-next-line fhevm-devex/no-null-type -- the type of Node: null when a signal ended the process
      node.on('exit', (code: number | null, signal: NodeJS.Signals | null) => {
        nodeGone = `the anvil on ${RPC_URL} exited mid-run (code ${String(code)}, signal ${String(signal)})`;
      });
      // Killed on the way out even if this process dies abnormally, so a crashed run cannot leave an
      // orphaned node holding the port for the next one.
      process.on('exit', killNode);
      await _waitForNode(60_000);
      provider = new JsonRpcProvider(RPC_URL, undefined, { staticNetwork: true });

      let v13: Readonly<Record<string, string>> = {};
      /** Whether the deploy sealed a manifest — the subtests below all read one. */
      let v13Deployed = false;

      await t.test('v13 deploys from scratch through its own CREATE2 coordinator', async () => {
        _announce(2, STEPS, 'deploy v13 with ../v13 deploy-cli --stage all (3 forge builds, 22 creates, steps A-F)');
        rmSync(_outDirAbs(v13Root), {
          recursive: true,
          force: true,
        });
        // `<vN-1>` has an operator entry point (`deploy-cli`, run from its create2-deploy/ folder, where its
        // relative --out-dir lands); `<vN-2>`, the generation `<vN-1>` upgrades from, predated it and was run as
        // `node <file>.ts`.
        const { ok, output } = await _runCoordinator(
          join(v13Root, 'create2-deploy'),
          join(v13Root, 'create2-deploy', 'deploy-cli'),
          [
            '--config',
            'anvil-config.json',
            // --rpc-url beats the config file (common.ts resolveOptions), which is what lets this run on a
            // private port while reusing the checked-in rehearsal config for everything else.
            '--rpc-url',
            RPC_URL,
            '--out-dir',
            OUT_DIR_ARG,
            '--deployment-id',
            DEPLOYMENT_ID,
            '--stage',
            'all',
          ],
        );
        if (!ok) {
          // The node is PROBED rather than judged from `nodeGone` alone: the probe says whether it answers
          // right now, whatever order the child-process events arrived in.
          const detail = (await _portIsOpen()) ? '' : ` — ${nodeGone ?? `the anvil on ${RPC_URL} stopped answering`}`;
          assert.fail(`v13 create2 deploy failed${detail}:\n${output.slice(-4000)}`);
        }
        v13 = _manifestAddresses(v13Root);
        // Asserted here so a role the deploy failed to seal is reported against the deploy, rather than
        // later as an unhelpful "bad argument" from the upgrade.
        for (const role of LIVE_ROLES) _addressOf(v13, role);
        v13Deployed = true;
      });

      /**
       * Why the subtests below cannot run, or undefined. They all read the manifest the deploy sealed, so
       * without one they report `manifest has no usable ACL_ADDRESS` — three failures for a single cause,
       * none of them naming it. Skipping leaves exactly one failure to read.
       */
      const noStackReason = (): string | undefined =>
        v13Deployed ? undefined : 'the v13 deploy above failed, so there is no stack to inspect';

      /** Skips `st` when there is no stack, and reports whether it did. */
      const needsV13 = (st: { readonly skip: (reason: string) => void }): boolean => {
        const reason = noStackReason();
        if (reason === undefined) return false;
        st.skip(reason);
        return true;
      };

      // Captured BEFORE the upgrade: the invariants are about what did NOT change, and the
      // pre-upgrade values are gone by the time the upgrade has run.
      let ownerBefore = '';
      let adminBefore = '';
      let pauserSetBefore = '';
      let handleBefore = '';

      await t.test('every deployed contract reports its v13 version', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(3, STEPS, 'read the v13 versions back');
        assert.ok(provider);
        const table = _contractVersions(v13Root);
        for (const [role, key] of [
          ['ACL_ADDRESS', 'acl'],
          ['FHEVM_EXECUTOR_ADDRESS', 'fhevmExecutor'],
          ['KMS_VERIFIER_ADDRESS', 'kmsVerifier'],
          ['INPUT_VERIFIER_ADDRESS', 'inputVerifier'],
          ['HCU_LIMIT_ADDRESS', 'hcuLimit'],
          ['PROTOCOL_CONFIG_ADDRESS', 'protocolConfig'],
          ['KMS_GENERATION_ADDRESS', 'kmsGeneration'],
          ['CLEARTEXT_ARITHMETIC_ADDRESS', 'cleartextArithmetic'],
          ['PAUSER_SET_ADDRESS', 'pauserSet'],
        ] as const) {
          assert.equal(await _versionOf(provider, _addressOf(v13, role)), _expectVersion(table, key), role);
        }
      });

      await t.test('the freshly deployed v13 ACL is a CleartextACL reporting v13', async (st: TestContext) => {
        if (needsV13(st)) return;
        assert.ok(provider);
        const acl = _view<AclView>(_addressOf(v13, 'ACL_ADDRESS'), ACL_ABI, provider);
        assert.equal(await acl.IS_CLEARTEXT(), true, 'the v13 ACL must advertise IS_CLEARTEXT');
        assert.equal(await acl.CLEARTEXT_PROTOCOL_VERSION(), 13n, 'the v13 ACL must report 13');
      });

      await t.test('the v13 stack is owned through ACLOwner, with nothing dangling', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(4, STEPS, 'snapshot v13 ownership and pausers');
        assert.ok(provider);
        const acl = _view<AclView>(_addressOf(v13, 'ACL_ADDRESS'), ACL_ABI, provider);
        const aclOwner = _view<OwnableView>(_addressOf(v13, 'ACL_OWNER'), OWNABLE_ABI, provider);

        ownerBefore = await acl.owner();
        adminBefore = await aclOwner.owner();
        pauserSetBefore = await acl.getPauserSetAddress();

        assert.equal(ownerBefore.toLowerCase(), _addressOf(v13, 'ACL_OWNER').toLowerCase(), 'ACL.owner() is ACLOwner');
        // A dangling pending owner on either contract is a latent takeover: whoever holds that key can
        // accept at any later moment. It is a completion condition, not tidiness.
        assert.equal(await acl.pendingOwner(), ZERO, 'ACL.pendingOwner() == 0');
        assert.equal(await aclOwner.pendingOwner(), ZERO, 'ACLOwner.pendingOwner() == 0');
        assert.equal(
          pauserSetBefore.toLowerCase(),
          _addressOf(v13, 'PAUSER_SET_ADDRESS').toLowerCase(),
          'the ACL points at the sealed PauserSet',
        );
        const pauserSet = _view<PauserSetView>(pauserSetBefore, PAUSER_SET_ABI, provider);
        assert.equal(await pauserSet.isPauser(_addressOf(v13, 'ACL_OWNER')), true, 'ACLOwner is a pauser');
      });

      await t.test('a cleartext handle exists before the upgrade', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(5, STEPS, 'write a cleartext handle through the v13 executor (it must survive the upgrade)');
        assert.ok(provider);
        const wallet = HDNodeWallet.fromPhrase(
          'test test test test test test test test test test test junk',
          undefined,
          "m/44'/60'/0'/0/0",
        ).connect(provider);
        // Cast once, like `_view()`: ethers' proxy methods are typed as possibly undefined.
        const executor = new Contract(
          _addressOf(v13, 'FHEVM_EXECUTOR_ADDRESS'),
          TRIVIAL_ENCRYPT_ABI,
          wallet,
        ) as unknown as TrivialEncryptWriter;
        const receipt = await (await executor.trivialEncrypt(42n, 5)).wait();
        assert.ok(receipt, 'trivialEncrypt receipt');
        const iface = new Interface(TRIVIAL_ENCRYPT_ABI);
        for (const log of receipt.logs) {
          try {
            const parsed = iface.parseLog(log as Parameters<Interface['parseLog']>[0]);
            if (parsed?.name === 'TrivialEncrypt') handleBefore = String(parsed.args.result);
          } catch {
            // Receipt also contains ACL/CleartextDB logs; only the executor event is relevant.
          }
        }
        assert.match(handleBefore, /^0x[0-9a-fA-F]{64}$/, 'TrivialEncrypt result handle');
      });

      await t.test('a wrong supplied live address is rejected before upgrade transactions', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(6, STEPS, 'negative: compute with a wrong ACL address must refuse (expect an Error below)');
        const wrong = {
          ...v13,
          ACL_ADDRESS: ZERO,
        };
        rmSync(_outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG), {
          recursive: true,
          force: true,
        });
        const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
          '--config',
          'create2-deploy/anvil-config.json',
          '--rpc-url',
          RPC_URL,
          '--out-dir',
          _outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG),
          '--deployment-id',
          `${DEPLOYMENT_ID}-wrong-address`,
          '--stage',
          'compute',
          ..._existingAddressArgs(wrong),
        ]);
        assert.equal(ok, false, 'compute accepted an address with no deployed v13 contract');
        assert.match(output, /ACL_ADDRESS|no code|address/i, output.slice(-4000));
      });

      await t.test('a migration seed with the wrong KMS signer set is rejected', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(7, STEPS, 'negative: compute with a wrong --migration must refuse (expect an Error below)');
        const migrationPath = join(v14Root, 'create2-deploy', WRONG_MIGRATION_FILE);
        writeFileSync(
          migrationPath,
          `${JSON.stringify(
            {
              kmsNodeParams: [
                {
                  txSenderAddress: _addressOf(v13, 'ACL_OWNER'),
                  signerAddress: ZERO,
                  ipAddress: '127.0.0.1',
                  storageUrl: 'file:///intentionally-wrong',
                  partyId: 1,
                  mpcIdentity: 'intentionally-wrong',
                  caCert: '0x',
                  storagePrefix: 'intentionally-wrong',
                },
              ],
              softwareVersion: '0.0.0-wrong',
              pcrValues: [],
            },
            null,
            2,
          )}\n`,
        );
        rmSync(_outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG), {
          recursive: true,
          force: true,
        });
        const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
          '--config',
          'create2-deploy/anvil-config.json',
          '--rpc-url',
          RPC_URL,
          '--out-dir',
          _outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG),
          '--deployment-id',
          `${DEPLOYMENT_ID}-wrong-migration`,
          '--stage',
          'compute',
          '--migration',
          migrationPath,
          ..._existingAddressArgs(v13),
        ]);
        assert.equal(ok, false, 'compute accepted a migration seed with the wrong KMS signers');
        assert.match(output, /migration KMS signers do not exactly match/, output.slice(-4000));
      });

      await t.test(
        'a migration seed with the live signers but a wrong stored node field is rejected',
        async (st: TestContext) => {
          if (needsV13(st)) return;
          _announce(
            7,
            STEPS,
            'negative: compute with a --migration whose node storageUrl is wrong (expect an Error below)',
          );
          const cast = (...args: string[]): string => {
            const run = spawnSync('cast', [...args, '--rpc-url', RPC_URL], { encoding: 'utf8' });
            assert.equal(run.status, 0, `cast ${args.join(' ')}: ${run.stderr}`);
            return run.stdout.trim();
          };
          // The live nodes, so the signers (and every other check) pass and only the stored-field comparison can
          // tell: before it, an anchor over a node set the chain does not hold went through compute and verify.
          const pc = _addressOf(v13, 'PROTOCOL_CONFIG_ADDRESS');
          const contextId = cast('call', pc, 'getCurrentKmsContextId()(uint256)').split(' ')[0] ?? '';
          const live = cast('call', pc, 'getKmsNodesForContext(uint256)((address,address,string,string)[])', contextId);
          const nodes = [...live.matchAll(/\((0x[0-9a-fA-F]{40}), (0x[0-9a-fA-F]{40}), "([^"]*)", "([^"]*)"\)/g)].map(
            ([, txSenderAddress, signerAddress, ipAddress, storageUrl]: RegExpExecArray, i: number) => ({
              txSenderAddress,
              signerAddress,
              ipAddress,
              storageUrl: i === 0 ? `${storageUrl ?? ''}-intentionally-wrong` : storageUrl,
              partyId: i + 1,
              mpcIdentity: `kms-core-${String(i + 1)}`,
              caCert: '0x',
              storagePrefix: `cleartext-${String(i + 1)}`,
            }),
          );
          assert.ok(nodes.length > 0, `could not parse the live KMS nodes: ${live}`);
          const migrationPath = join(v14Root, 'create2-deploy', WRONG_MIGRATION_FILE);
          writeFileSync(
            migrationPath,
            `${JSON.stringify(
              {
                kmsNodeParams: nodes,
                softwareVersion: '0.0.0-wrong',
                pcrValues: [],
              },
              null,
              2,
            )}\n`,
          );
          rmSync(_outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG), {
            recursive: true,
            force: true,
          });
          const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
            '--config',
            'create2-deploy/anvil-config.json',
            '--rpc-url',
            RPC_URL,
            '--out-dir',
            _outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG),
            '--deployment-id',
            `${DEPLOYMENT_ID}-wrong-node-field`,
            '--stage',
            'compute',
            '--migration',
            migrationPath,
            ..._existingAddressArgs(v13),
          ]);
          assert.equal(ok, false, 'compute accepted a migration seed whose storageUrl the chain does not hold');
          assert.match(output, /migration kmsNodeParams do not match the live v13 nodes/, output.slice(-4000));
        },
      );

      await t.test('a proxy running an implementation its record does not show is refused', async (st: TestContext) => {
        if (needsV13(st)) return;
        _announce(7, STEPS, 'negative: a proxy re-pointed behind the record must refuse (expect an Error below)');
        // InputVerifier re-pointed to an exact copy of its own implementation, at another address: the stack
        // behaves the same, so every other check passes, and only the record comparison can tell.

        const cast = (...args: string[]): string => {
          const run = spawnSync('cast', [...args, '--rpc-url', RPC_URL], { encoding: 'utf8' });
          assert.equal(run.status, 0, `cast ${args.join(' ')}: ${run.stderr}`);
          return run.stdout.trim();
        };
        const slot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
        const proxy = _addressOf(v13, 'INPUT_VERIFIER_ADDRESS');
        const original = cast('storage', proxy, slot);
        const recorded = `0x${original.slice(-40)}`;
        const copy = `0x${'1c'.repeat(20)}`;
        cast('rpc', 'anvil_setCode', copy, cast('code', recorded));
        cast('rpc', 'anvil_setStorageAt', proxy, slot, `0x${'0'.repeat(24)}${copy.slice(2)}`);
        try {
          rmSync(_outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG), {
            recursive: true,
            force: true,
          });
          const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
            '--config',
            'create2-deploy/anvil-config.json',
            '--rpc-url',
            RPC_URL,
            '--out-dir',
            _outDirAbs(v14Root, NEGATIVE_OUT_DIR_ARG),
            '--deployment-id',
            DEPLOYMENT_ID,
            '--previous-manifest',
            join(_outDirAbs(v13Root), 'manifest.json'),
            '--stage',
            'compute',
            ..._existingAddressArgs(v13),
          ]);
          assert.equal(ok, false, 'compute accepted a proxy running an unrecorded implementation');
          assert.match(output, new RegExp(`FAIL INPUT_VERIFIER_ADDRESS\\s+runs ${copy}`, 'i'), output.slice(-4000));
          assert.match(output, /the live stack is not the recorded one/, output.slice(-4000));
        } finally {
          cast('rpc', 'anvil_setStorageAt', proxy, slot, original);
          assert.equal(cast('storage', proxy, slot), original, 'the InputVerifier slot is restored');
        }
      });

      const upgradeSkip = noStackReason();
      let v14Upgraded = false;

      await t.test(
        'v14 upgrades the live v13 stack through its own CREATE2 coordinator',
        { skip: upgradeSkip },
        async () => {
          _announce(
            8,
            STEPS,
            'upgrade with upgrade-cli --stage all (compute, creates, rehearse on a fork, materialize, verify)',
          );
          rmSync(_outDirAbs(v14Root), {
            recursive: true,
            force: true,
          });
          const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
            '--config',
            'create2-deploy/anvil-config.json',
            '--rpc-url',
            RPC_URL,
            '--out-dir',
            _outDirAbs(v14Root),
            // The SAME deployment id as the deploy, deliberately: `_salt` mixes `cfg.version`, so `<N>`
            // against the `<vN-1>` deploy's `<N-1>` already yields a disjoint salt namespace for the same role
            // names. Reusing the id is therefore correct and preferred.
            '--deployment-id',
            DEPLOYMENT_ID,
            // The deploy's own seal, so the upgrade's links to it (the explicit addresses below still win).
            '--previous-manifest',
            join(_outDirAbs(v13Root), 'manifest.json'),
            '--stage',
            'all',
            '--handle',
            handleBefore,
            ..._existingAddressArgs(v13),
          ]);
          assert.ok(ok, `v14 create2 upgrade failed:\n${output.slice(-4000)}`);
          // The last stage matches the seven new implementations to this build, and submits nothing on an anvil.
          assert.match(output, /every one of the 7 contracts matches the init code/, 'the explorers stage matched');
          assert.match(output, /dry run \(an anvil\): nothing submitted/);
          v14Upgraded = true;
        },
      );

      const needsV14 = (st: { readonly skip: (reason: string) => void }): boolean => {
        if (v14Upgraded) return false;
        st.skip(upgradeSkip ?? 'the v14 upgrade above failed');
        return true;
      };

      await t.test(
        'the upgrade record links to the deploy by sha256, and is dated by its ACLOwner.upgrade',
        { skip: upgradeSkip },
        (st: TestContext) => {
          if (needsV14(st)) return;
          const outDir = _outDirAbs(v14Root);
          const before = join(_outDirAbs(v13Root), 'manifest.json');
          const previous = sealedManifest(outDir).previous as Record<string, unknown> | undefined;
          assert.ok(previous, 'the upgrade seal has a previous block');
          assert.equal(resolvePath(outDir, String(previous.path)), before, 'previous.path resolves to the deploy seal');
          assert.equal(previous.sha256, createHash('sha256').update(readFileSync(before)).digest('hex'));
          assert.equal(previous.deploymentId, DEPLOYMENT_ID);
          assert.equal(previous.version, sealedManifest(_outDirAbs(v13Root)).version);
          const event = assertStampedRecord(outDir, v14Root, 'upgrade');
          const report = JSON.parse(readFileSync(join(outDir, 'verify-report.json'), 'utf8')) as {
            materializeTx?: string;
          };
          assert.equal(event.defining.hash, report.materializeTx, 'dated by the ACLOwner.upgrade verify found');
        },
      );

      await t.test(
        'the seven re-pointed contracts now report v14 versions',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          _announce(9, STEPS, 'read the v14 versions back, and InputVerifier still at v13');
          assert.ok(provider);
          const table = _contractVersions(v14Root);
          for (const [role, key] of [
            ['PROTOCOL_CONFIG_ADDRESS', 'protocolConfig'],
            ['KMS_GENERATION_ADDRESS', 'kmsGeneration'],
            ['ACL_ADDRESS', 'acl'],
            ['FHEVM_EXECUTOR_ADDRESS', 'fhevmExecutor'],
            ['HCU_LIMIT_ADDRESS', 'hcuLimit'],
            ['KMS_VERIFIER_ADDRESS', 'kmsVerifier'],
            ['CLEARTEXT_ARITHMETIC_ADDRESS', 'cleartextArithmetic'],
          ] as const) {
            assert.equal(
              await _versionOf(provider, _addressOf(v13, role)),
              _expectVersion(table, key),
              `${role} -> v14`,
            );
          }
          // The negative half, which a list of positive expectations cannot give: InputVerifier is deliberately
          // absent from the op list, so a moved version there means something re-pointed a proxy nobody
          // intended to touch. `<vN>`'s table holds its `<vN-1>` value, which is what "unchanged" means here.
          const before = _contractVersions(v13Root);
          for (const [role, key] of [['INPUT_VERIFIER_ADDRESS', 'inputVerifier']] as const) {
            assert.equal(
              _expectVersion(table, key),
              _expectVersion(before, key),
              `${key} did not move between generations`,
            );
            assert.equal(
              await _versionOf(provider, _addressOf(v13, role)),
              _expectVersion(before, key),
              `${role} is untouched`,
            );
          }
        },
      );

      await t.test(
        'no proxy was created: the sealed address set is the live one',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          _announce(10, STEPS, 'check the sealed address set, the seven implementations, ownership and pausers');
          assert.ok(provider);
          const v14 = _manifestAddresses(v14Root);
          for (const live of LIVE_ROLES) {
            assert.equal(
              _addressOf(v14, live).toLowerCase(),
              _addressOf(v13, live).toLowerCase(),
              `${live} was re-sealed as is`,
            );
          }
          // The seven implementations are the only addresses in this flow that were PREDICTED rather than
          // supplied, so this is where a colliding or wrongly derived salt would show up.
          for (const role of [
            'PROTOCOL_CONFIG_ADDRESS',
            'KMS_GENERATION_ADDRESS',
            'ACL_ADDRESS',
            'FHEVM_EXECUTOR_ADDRESS',
            'HCU_LIMIT_ADDRESS',
            'KMS_VERIFIER_ADDRESS',
            'CLEARTEXT_ARITHMETIC_ADDRESS',
          ] as const) {
            const address = _addressOf(v14, `IMPL_${role}`);
            assert.notEqual(await provider.getCode(address), '0x', `no code at IMPL_${role}`);
            for (const live of LIVE_ROLES) {
              assert.notEqual(
                address.toLowerCase(),
                _addressOf(v13, live).toLowerCase(),
                `IMPL_${role} collides with ${live}`,
              );
            }
          }
        },
      );

      await t.test(
        'the upgraded ACL is still a CleartextACL, now reporting v14',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          assert.ok(provider);
          // The upgrade deploys a fresh ACL implementation of its own. If it ever reinstated the upstream
          // `ACL`, an upgraded stack would silently stop advertising itself and these calls would revert.
          const acl = _view<AclView>(_addressOf(v13, 'ACL_ADDRESS'), ACL_ABI, provider);
          assert.equal(await acl.IS_CLEARTEXT(), true, 'the upgraded ACL must still advertise IS_CLEARTEXT');
          assert.equal(await acl.CLEARTEXT_PROTOCOL_VERSION(), 14n, 'the upgraded ACL must report 14');
        },
      );

      await t.test(
        '--deployment takes the latest event of the stack folder, so the next upgrade starts from this record',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          // The two records as they would be archived: a stack folder, one numbered folder per event.
          const root = mkdtempSync(join(tmpdir(), 'create2-stack-'));
          try {
            const stack = join(root, DEPLOYMENT_ID);
            const archive = (event: string, kind: string, outDir: string): void => {
              mkdirSync(join(stack, event), { recursive: true });
              for (const file of ['manifest.json', 'addresses.sol', 'journal.jsonl']) {
                cpSync(join(outDir, file), join(stack, event, 'record', file), { recursive: true });
              }
              const config = {
                deploymentId: DEPLOYMENT_ID,
                admin: sealedManifest(outDir).admin,
                outDir: 'record',
              };
              writeFileSync(join(stack, event, `${kind}.config.json`), JSON.stringify(config));
            };
            archive('00-deploy-v0.0-2026-01-01', 'deploy', _outDirAbs(v13Root));
            archive('01-upgrade-v1.0-2026-01-02', 'upgrade', _outDirAbs(v14Root));
            const latest = join(stack, '01-upgrade-v1.0-2026-01-02', 'record', 'manifest.json');

            const { ok, output } = await _runCoordinator(v14Root, UPGRADE_CLI, [
              '--deployment',
              stack,
              '--rpc-url',
              RPC_URL,
              '--out-dir',
              join(root, 'next', 'record'),
              '--stage',
              'compute',
            ]);
            // Accepted as the previous manifest, all eleven roles from it...
            assert.ok(
              output.includes(`previous         ${latest}`),
              `the latest event's seal is the previous:\n${output.slice(-3000)}`,
            );
            assert.match(output, /11\/11 roles/);
            // ...and then refused: the live stack is already the generation this tool upgrades to.
            assert.ok(!ok, 'compute must refuse a stack that is already upgraded');
          } finally {
            rmSync(root, {
              recursive: true,
              force: true,
            });
          }
        },
      );

      await t.test(
        'ownership and the pauser set survived the upgrade',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          assert.ok(provider);
          // The invariant that makes the whole operation safe, and the one every version check above would
          // pass without noticing: an upgrade may move code, never authority.
          const acl = _view<AclView>(_addressOf(v13, 'ACL_ADDRESS'), ACL_ABI, provider);
          const aclOwner = _view<OwnableView>(_addressOf(v13, 'ACL_OWNER'), OWNABLE_ABI, provider);

          assert.equal(await acl.owner(), ownerBefore, 'ACL.owner() unchanged');
          assert.equal(await aclOwner.owner(), adminBefore, 'ACLOwner.owner() unchanged');
          assert.equal(await acl.pendingOwner(), ZERO, 'no ACL transfer was even started');
          assert.equal(await aclOwner.pendingOwner(), ZERO, 'no ACLOwner transfer was even started');
          assert.equal(
            (await acl.getPauserSetAddress()).toLowerCase(),
            pauserSetBefore.toLowerCase(),
            'the ACL still points at the same PauserSet',
          );
          const pauserSet = _view<PauserSetView>(pauserSetBefore, PAUSER_SET_ABI, provider);
          assert.equal(await pauserSet.isPauser(_addressOf(v13, 'ACL_OWNER')), true, 'ACLOwner is still a pauser');
        },
      );

      /**
       * The already-upgraded path. An interrupted run is resumed by re-running the same command, so every
       * stage must recognize a stack that has already been upgraded and finish rather than fail — and the
       * one stage that would be dangerous to repeat, `compute`, must refuse.
       */
      await t.test(
        'an already-upgraded stack is recognized: all resumes, compute refuses',
        { skip: upgradeSkip },
        async (st: TestContext) => {
          if (needsV14(st)) return;
          const common = [
            '--config',
            'create2-deploy/anvil-config.json',
            '--rpc-url',
            RPC_URL,
            '--out-dir',
            _outDirAbs(v14Root),
            '--deployment-id',
            DEPLOYMENT_ID,
            ..._existingAddressArgs(v13),
          ];

          _announce(
            11,
            STEPS,
            're-run --stage all on the upgraded stack (must resume and send nothing), status, compute must refuse',
          );
          const again = await _runCoordinator(v14Root, UPGRADE_CLI, [
            ...common,
            '--stage',
            'all',
            '--handle',
            handleBefore,
          ]);
          assert.ok(again.ok, `second --stage all failed:\n${again.output.slice(-4000)}`);
          assert.match(again.output, /Compute: already sealed .* skipping/, 'compute is skipped, from the chain');
          assert.match(again.output, /already present 7/, 'no create is re-sent');
          assert.match(again.output, /already materialized; run verify/, 'the gate recognizes the upgraded stack');
          assert.match(again.output, /nothing left to rehearse/, 'the rehearsal steps aside');
          assert.match(again.output, /materialize already complete/, 'the atomic call is not repeated');
          assert.match(again.output, /OK - every terminal condition for the upgrade/, 'verify still holds');

          _note('status');
          const status = await _runCoordinator(v14Root, UPGRADE_CLI, [...common, '--stage', 'status']);
          assert.ok(status.ok, status.output.slice(-2000));
          assert.match(status.output, /materialize: done/, status.output.slice(-2000));

          // The sealed init parameters are the package defaults: what a stack deployed from anvil's mnemonic
          // must have been given, and what the anchor hash verify checked was computed from.
          _note('params');
          const params = await _runCoordinator(v14Root, UPGRADE_CLI, [...common, '--stage', 'params']);
          assert.ok(params.ok, params.output.slice(-2000));
          assert.match(params.output, /mpcIdentity\s+kms-core-1-cleartext-core-1/, params.output.slice(-2000));
          assert.match(params.output, /storagePrefix\s+cleartext-1/, params.output.slice(-2000));
          assert.match(params.output, /softwareVersion\s+0\.0\.0-cleartext/, params.output.slice(-2000));

          _note('compute must refuse (expect an Error below)');
          const recompute = await _runCoordinator(v14Root, UPGRADE_CLI, [...common, '--stage', 'compute']);
          assert.equal(recompute.ok, false, 'compute must refuse once contracts are on chain');
          assert.match(recompute.output, /already put contracts on chain/, recompute.output.slice(-2000));
        },
      );
    } finally {
      provider?.destroy();
      killNode();
      process.off('exit', killNode);
      rmSync(_outDirAbs(PREVIOUS_GENERATION_DIR_ABS_PATH), {
        recursive: true,
        force: true,
      });
      rmSync(_outDirAbs(PACKAGE_ROOT_ABS_PATH), {
        recursive: true,
        force: true,
      });
      rmSync(_outDirAbs(PACKAGE_ROOT_ABS_PATH, NEGATIVE_OUT_DIR_ARG), {
        recursive: true,
        force: true,
      });
      rmSync(join(PACKAGE_ROOT_ABS_PATH, 'create2-deploy', WRONG_MIGRATION_FILE), { force: true });
    }
  },
);
