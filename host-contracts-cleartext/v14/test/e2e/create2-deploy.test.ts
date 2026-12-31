// The CREATE2 path, fresh: a new anvil, a stack of this package's generation deployed by its own
// `create2-deploy` coordinator, and the terminal conditions read back independently of it.
//
// Run: npm run test:create2-deploy-e2e
//
// The sibling `upgrade/create2.test.ts` starts from the previous generation and upgrades it; this one has
// no previous generation at all. The two are separate on purpose: a broken fresh deploy and a broken
// upgrade are different defects, and one failing must not hide the other behind a skip.
//
// Same policies as the upgrade test: a private port checked for occupancy, a dedicated out-dir, skips
// that name what is missing, and a cleanup that leaves nothing behind.
//
// It runs the way an OPERATOR does: from a folder of its own, outside the repository, holding a config
// file whose `"outDir": "out"` resolves against that folder. The upgrade test keeps its out dir inside
// `create2-deploy/`, so the two layouts are both exercised.

import type { TestContext } from 'node:test';
import type { ChildProcess } from 'node:child_process';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test from 'node:test';
import { Contract, JsonRpcProvider } from 'ethers';
import { PACKAGE_ROOT_ABS_PATH } from '../../internal/constants.ts';
import { assertStampedRecord } from './record.ts';
import { testPort } from '../../internal/testPorts.ts';

////////////////////////////////////////////////////////////////////////////////
// Configuration
////////////////////////////////////////////////////////////////////////////////

/** This suite's own port: away from the default anvil port and from every other suite, so none can share a node. */
const PORT = testPort('create2-deploy');
const RPC_URL = `http://127.0.0.1:${PORT}`;

const DEPLOYMENT_ID = 'create2-deploy-e2e';

/** This package's generation, from its folder name (`v<N>`): what the stack must call itself. */
const GENERATION = basename(PACKAGE_ROOT_ABS_PATH);
const PROTOCOL_VERSION = BigInt(GENERATION.slice(1));

/** The operator's folder: outside the repository, created fresh, removed at the end. */
const OPERATOR_DIR = mkdtempSync(join(tmpdir(), 'create2-deploy-e2e-'));
const CONFIG_NAME = 'deploy.config.json';

/**
 * `"outDir": "out"` in the config, which must land beside the config file, not in the repository.
 */
function _outDirAbs(): string {
  return join(OPERATOR_DIR, 'out');
}

function _writeOperatorConfig(): void {
  const config = {
    rpcUrl: RPC_URL,
    deploymentId: DEPLOYMENT_ID,
    outDir: 'out',
    confirmations: 0,
    finality: false,
    git: false,
  };
  writeFileSync(join(OPERATOR_DIR, CONFIG_NAME), `${JSON.stringify(config, null, 2)}\n`);
}

////////////////////////////////////////////////////////////////////////////////
// Prerequisites and harness
////////////////////////////////////////////////////////////////////////////////

function _haveBinary(name: string): boolean {
  return spawnSync(name, ['--version'], { stdio: 'ignore' }).status === 0;
}

function _blockedReason(): string | undefined {
  for (const bin of ['anvil', 'forge'] as const) {
    if (!_haveBinary(bin)) return `${bin} not found — install foundry (https://getfoundry.sh)`;
  }
  return undefined;
}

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
 * Runs the coordinator, streaming its output live AND capturing it, so the operator sees progress and a
 * failure can still be quoted into the assertion.
 */
function _runCoordinator(args: readonly string[]): Promise<CoordinatorRun> {
  return new Promise((resolve: (run: CoordinatorRun) => void) => {
    const child = spawn(join(PACKAGE_ROOT_ABS_PATH, 'create2-deploy', 'deploy-cli'), args, {
      cwd: OPERATOR_DIR,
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

const STEPS = 5;

/**
 * Nothing: run from OPERATOR_DIR, `deploy-cli` finds `./deploy.config.json` by itself — exactly what an
 * operator types.
 */
const COMMON_ARGS = [] as const;

function _manifestAddresses(): Readonly<Record<string, string>> {
  const path = join(_outDirAbs(), 'manifest.json');
  assert.ok(existsSync(path), `no manifest sealed at ${path}`);
  const parsed = JSON.parse(readFileSync(path, 'utf8')) as { address?: Record<string, string> };
  assert.ok(parsed.address, `manifest at ${path} has no "address" object`);
  return parsed.address;
}

/**
 * `CONTRACT_VERSIONS` read as text from the generated `pkg/ts/versions.ts` — what the build produced.
 */
function _contractVersions(): Readonly<Record<string, string>> {
  const path = join(PACKAGE_ROOT_ABS_PATH, 'pkg', 'ts', 'versions.ts');
  assert.ok(existsSync(path), `no generated versions table at ${path} — run: make generate`);
  const out: Record<string, string> = {};
  for (const [, key, value] of readFileSync(path, 'utf8').matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*): '([^']+)',$/gm)) {
    if (key !== undefined && value !== undefined) out[key] = value;
  }
  assert.ok(Object.keys(out).length >= 5, `parsed only ${Object.keys(out).length} versions from ${path}`);
  return out;
}

function _addressOf(manifest: Readonly<Record<string, string>>, role: string): string {
  const a = manifest[role];
  assert.ok(a !== undefined && /^0x[0-9a-fA-F]{40}$/.test(a), `manifest has no usable ${role}`);
  return a;
}

function _expectVersion(table: Readonly<Record<string, string>>, key: string): string {
  const want = table[key];
  assert.ok(want !== undefined, `the generated versions table has no "${key}"`);
  return want;
}

type VersionedView = { getVersion(): Promise<string> };
type OwnableView = {
  owner(): Promise<string>;
  pendingOwner(): Promise<string>;
};
type AclView = OwnableView & {
  getPauserSetAddress(): Promise<string>;
  getFHEVMExecutorAddress(): Promise<string>;
  IS_CLEARTEXT(): Promise<boolean>;
  CLEARTEXT_PROTOCOL_VERSION(): Promise<bigint>;
};
type PauserSetView = { isPauser(account: string): Promise<boolean> };

const VERSIONED_ABI = ['function getVersion() view returns (string)'];
const OWNABLE_ABI = ['function owner() view returns (address)', 'function pendingOwner() view returns (address)'];
const ACL_ABI = [
  ...OWNABLE_ABI,
  'function getPauserSetAddress() view returns (address)',
  'function getFHEVMExecutorAddress() view returns (address)',
  // Only `CleartextACL` answers these; the upstream `ACL` has no such selectors.
  'function IS_CLEARTEXT() view returns (bool)',
  'function CLEARTEXT_PROTOCOL_VERSION() view returns (uint256)',
];
const PAUSER_SET_ABI = ['function isPauser(address) view returns (bool)'];
const ZERO = `0x${'0'.repeat(40)}`;

/** anvil account 1 — `anvil-config.json`'s `admin`, the account that takes root in step F. */
const ANVIL_ADMIN = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

function _view<T>(address: string, abi: readonly string[], provider: JsonRpcProvider): T {
  return new Contract(address, abi, provider) as unknown as T;
}

////////////////////////////////////////////////////////////////////////////////
// The test
////////////////////////////////////////////////////////////////////////////////

/** Every proxy role the deploy materializes, with its key in the generated versions table. */
const VERSIONED_ROLES = [
  ['ACL_ADDRESS', 'acl'],
  ['FHEVM_EXECUTOR_ADDRESS', 'fhevmExecutor'],
  ['KMS_VERIFIER_ADDRESS', 'kmsVerifier'],
  ['INPUT_VERIFIER_ADDRESS', 'inputVerifier'],
  ['HCU_LIMIT_ADDRESS', 'hcuLimit'],
  ['PROTOCOL_CONFIG_ADDRESS', 'protocolConfig'],
  ['KMS_GENERATION_ADDRESS', 'kmsGeneration'],
  ['CLEARTEXT_ARITHMETIC_ADDRESS', 'cleartextArithmetic'],
  ['CLEARTEXT_DB_ADDRESS', 'cleartextDB'],
  ['PAUSER_SET_ADDRESS', 'pauserSet'],
] as const;

void test(
  `create2-deploy: fresh anvil, a ${GENERATION} stack through the CREATE2 coordinator`,
  { skip: _blockedReason() },
  async (t: TestContext) => {
    if (await _portIsOpen()) {
      t.skip(`something is already listening on ${RPC_URL} — refusing to deploy onto it`);
      return;
    }

    let node: ChildProcess | undefined;
    let provider: JsonRpcProvider | undefined;
    let nodeGone: string | undefined;
    const killNode = (): void => {
      if (node?.exitCode === null && node.signalCode === null) node.kill('SIGTERM');
    };

    try {
      _announce(1, STEPS, `start a fresh anvil on ${RPC_URL}`);
      node = spawn('anvil', ['--silent', '--host', '127.0.0.1', '--port', String(PORT)], { stdio: 'ignore' });
      // eslint-disable-next-line fhevm-devex/no-null-type -- the type of Node: null when a signal ended the process
      node.on('exit', (code: number | null, signal: NodeJS.Signals | null) => {
        nodeGone = `the anvil on ${RPC_URL} exited mid-run (code ${String(code)}, signal ${String(signal)})`;
      });
      process.on('exit', killNode);
      await _waitForNode(60_000);
      provider = new JsonRpcProvider(RPC_URL, undefined, { staticNetwork: true });

      let manifest: Readonly<Record<string, string>> = {};
      let deployed = false;

      // Preflight only, so seconds: no build, no transaction. On anvil the admin signs as account 1, so any
      // other --admin is a mismatch, and root must never be handed to an address the signer is not.
      await t.test('an --admin that is not the admin signer is refused before anything runs', async () => {
        _writeOperatorConfig();
        const outDir = join(OPERATOR_DIR, 'wrong-admin');
        const { ok, output } = await _runCoordinator([
          ...COMMON_ARGS,
          '--admin',
          '0x000000000000000000000000000000000000dEaD',
          '--out-dir',
          outDir,
          '--stage',
          'compute',
        ]);
        assert.equal(ok, false, 'a mismatched --admin was accepted');
        assert.match(output, /They have to be the same account/, output.slice(-2000));
        assert.ok(!existsSync(join(outDir, 'manifest.json')), 'nothing may be sealed for a refused admin');
      });

      await t.test('the coordinator deploys and verifies the whole stack in one run', async () => {
        _announce(
          2,
          STEPS,
          `deploy ${GENERATION} with deploy-cli --stage all (3 forge builds, 22 creates, steps A-F, verify)`,
        );
        rmSync(_outDirAbs(), {
          recursive: true,
          force: true,
        });
        _writeOperatorConfig();
        const { ok, output } = await _runCoordinator([...COMMON_ARGS, '--stage', 'all']);
        if (!ok) {
          const detail = (await _portIsOpen()) ? '' : ` — ${nodeGone ?? `the anvil on ${RPC_URL} stopped answering`}`;
          assert.fail(`${GENERATION} create2 deploy failed${detail}:\n${output.slice(-4000)}`);
        }
        assert.match(output, /OK - every terminal condition/, 'the deploy ran its own verify');
        // The last stage finds every create of the deploy on chain and matches it to this build. On an anvil it
        // submits nothing.
        assert.match(output, /every one of the 22 contracts matches the init code/, 'the explorers stage matched');
        assert.match(output, /dry run \(an anvil\): nothing submitted/);
        // Every value step D seeded is checked against LibFhevmCleartextConfig, not only the signer sets.
        for (const check of [
          'InputVerifier EIP-712 domain chainId (gateway chain)',
          'KMSVerifier EIP-712 domain verifyingContract',
          'ProtocolConfig KMS nodes - txSenderAddress',
          'KMS node 4 storageUrl',
          'HCULimit.getMaxHCUPerTx()',
        ]) {
          assert.ok(output.includes(`ok   ${check}`), `verify checked: ${check}`);
        }
        // The config names no admin: it is derived from the admin signer, and preflight says so.
        assert.match(
          output,
          new RegExp(`admin\\s+${ANVIL_ADMIN}\\s+\\(from anvil account 1\\)`, 'i'),
          'the admin address derived from the admin signer',
        );
        // Forge wrote outside the repository through the config the coordinator generated there.
        assert.ok(existsSync(join(_outDirAbs(), '.foundry', 'foundry.toml')), 'generated forge config in the out dir');
        // Forge's "sensitive values" copy of each broadcast (the RPC URL) belongs to the deployment too.
        assert.ok(
          existsSync(join(_outDirAbs(), 'cache', 'FhevmDeployCreates.s.sol')),
          "forge's broadcast cache in the out dir, not in the tool checkout",
        );
        // compute's scratch file goes once the seal is complete: nothing after compute reads it.
        assert.ok(!existsSync(join(_outDirAbs(), 'pass2.json')), 'pass2.json left behind after a complete seal');
        manifest = _manifestAddresses();
        for (const [role] of VERSIONED_ROLES) _addressOf(manifest, role);
        _addressOf(manifest, 'ACL_OWNER');
        deployed = true;
      });

      const needsStack = (st: { readonly skip: (reason: string) => void }): boolean => {
        if (deployed) return false;
        st.skip('the deploy above failed, so there is no stack to inspect');
        return true;
      };

      await t.test(
        'the record is stamped for the archive: package version, event.json dated by the chain',
        (st: TestContext) => {
          if (needsStack(st)) return;
          assertStampedRecord(_outDirAbs(), PACKAGE_ROOT_ABS_PATH, 'deploy');
        },
      );

      await t.test(
        `every contract reports its ${GENERATION} version at its sealed address`,
        async (st: TestContext) => {
          if (needsStack(st)) return;
          _announce(3, STEPS, 'read every getVersion() back against the generated table');
          assert.ok(provider);
          const table = _contractVersions();
          for (const [role, key] of VERSIONED_ROLES) {
            const got = await _view<VersionedView>(_addressOf(manifest, role), VERSIONED_ABI, provider).getVersion();
            assert.equal(got, _expectVersion(table, key), role);
          }
        },
      );

      await t.test('the ACL sealed at its CREATE2 address is a CleartextACL', async (st: TestContext) => {
        if (needsStack(st)) return;
        assert.ok(provider);
        // The CREATE2 path deploys implementations of its own, so this is the only place that proves it
        // installed `CleartextACL` rather than the upstream `ACL`. A production ACL has no such selector
        // and the call would revert, which is exactly the distinction a consumer needs to be able to make.
        const acl = _view<AclView>(_addressOf(manifest, 'ACL_ADDRESS'), ACL_ABI, provider);
        assert.equal(await acl.IS_CLEARTEXT(), true, 'ACL must advertise IS_CLEARTEXT');
        assert.equal(
          await acl.CLEARTEXT_PROTOCOL_VERSION(),
          PROTOCOL_VERSION,
          `ACL must report protocol version ${PROTOCOL_VERSION}`,
        );
        // Same for the HCU limit, the last role to stop being an upstream contract. The CREATE2 lane picks
        // its implementations independently of every forge path, so this is the only place that proves it.
        const hcuLimit = _view<AclView>(_addressOf(manifest, 'HCU_LIMIT_ADDRESS'), ACL_ABI, provider);
        assert.equal(await hcuLimit.IS_CLEARTEXT(), true, 'HCULimit must advertise IS_CLEARTEXT');
      });

      await t.test('the admin holds root through ACLOwner, with nothing dangling', async (st: TestContext) => {
        if (needsStack(st)) return;
        _announce(4, STEPS, 'read ownership, pending owners, pauser and baked addresses back');
        assert.ok(provider);
        const acl = _view<AclView>(_addressOf(manifest, 'ACL_ADDRESS'), ACL_ABI, provider);
        const aclOwner = _view<OwnableView>(_addressOf(manifest, 'ACL_OWNER'), OWNABLE_ABI, provider);
        const pauserSet = _view<PauserSetView>(_addressOf(manifest, 'PAUSER_SET_ADDRESS'), PAUSER_SET_ABI, provider);

        assert.equal((await acl.owner()).toLowerCase(), _addressOf(manifest, 'ACL_OWNER').toLowerCase(), 'ACL.owner()');
        assert.equal(
          (await aclOwner.owner()).toLowerCase(),
          ANVIL_ADMIN.toLowerCase(),
          'ACLOwner.owner() is the admin',
        );
        // The deployer must not be root any more, and nobody may be able to become root later.
        assert.equal(await acl.pendingOwner(), ZERO, 'ACL.pendingOwner() == 0');
        assert.equal(await aclOwner.pendingOwner(), ZERO, 'ACLOwner.pendingOwner() == 0');
        assert.equal(await pauserSet.isPauser(_addressOf(manifest, 'ACL_OWNER')), true, 'ACLOwner is a pauser');
        assert.equal(
          (await acl.getPauserSetAddress()).toLowerCase(),
          _addressOf(manifest, 'PAUSER_SET_ADDRESS').toLowerCase(),
          'ACL bakes the sealed PauserSet',
        );
        assert.equal(
          (await acl.getFHEVMExecutorAddress()).toLowerCase(),
          _addressOf(manifest, 'FHEVM_EXECUTOR_ADDRESS').toLowerCase(),
          'ACL bakes the sealed FHEVMExecutor',
        );
      });

      await t.test('re-running every stage is a no-op, and verify still holds', async (st: TestContext) => {
        if (needsStack(st)) return;
        _announce(5, STEPS, 're-run --stage all (must send nothing), then --stage status');
        const again = await _runCoordinator([...COMMON_ARGS, '--stage', 'all']);
        assert.ok(again.ok, `second --stage all failed:\n${again.output.slice(-4000)}`);
        assert.match(again.output, /OK - every terminal condition/);
        _note('status');
        const status = await _runCoordinator([...COMMON_ARGS, '--stage', 'status']);
        assert.ok(status.ok, `status failed:\n${status.output.slice(-2000)}`);
        // A create verdict other than `done` names a role after it; the summary line `todo 0` does not.
        assert.doesNotMatch(status.output, /^\s+(todo|DRIFT|NO CODE|TOO BIG)\s+[A-Z_]/m, status.output.slice(-3000));
        assert.doesNotMatch(status.output, /BLOCKED|FATAL|WAITING/, status.output.slice(-3000));
      });

      await t.test(
        'verify is read-only: it never unlocks the admin keystore, and names the addresses',
        async (st: TestContext) => {
          if (needsStack(st)) return;
          _note('verify with no admin and an adminAccount whose keystore does not exist');
          // Unlocking it would fail (no such keystore, and stdin is not a terminal to prompt on), so this
          // passes only if verify takes the admin, like the deployer, from the manifest.
          const readOnlyConfig = 'readonly.config.json';
          writeFileSync(
            join(OPERATOR_DIR, readOnlyConfig),
            `${JSON.stringify(
              {
                rpcUrl: RPC_URL,
                deploymentId: DEPLOYMENT_ID,
                outDir: 'out',
                confirmations: 0,
                finality: false,
                git: false,
                adminAccount: 'no-such-keystore',
              },
              null,
              2,
            )}\n`,
          );
          const verify = await _runCoordinator(['--config', readOnlyConfig, '--stage', 'verify']);
          assert.ok(verify.ok, `read-only verify failed:\n${verify.output.slice(-3000)}`);
          assert.match(verify.output, /OK - every terminal condition/);
          // Every address a consumer configures is printed, as the manifest seals it.
          for (const role of ['ACL_ADDRESS', 'KMS_VERIFIER_ADDRESS', 'PAUSER_SET_ADDRESS', 'ACL_OWNER']) {
            assert.match(verify.output, new RegExp(`${role}\\s+${_addressOf(manifest, role)}`, 'i'), role);
          }
        },
      );
    } finally {
      provider?.destroy();
      killNode();
      process.off('exit', killNode);
      rmSync(OPERATOR_DIR, {
        recursive: true,
        force: true,
      });
    }
  },
);
