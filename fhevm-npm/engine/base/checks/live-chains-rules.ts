import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import { checkFhevmChainsOrigin } from '../../commands/check-fhevm-chains-origin.ts';
import type { Violation } from '../diagnostics.ts';
import { CHAINS_CONFIG_FILE, type RegistryReader, chainsConfigPath } from '../fhevm-chains.ts';
import { CHAIN_CONSTANTS_FACE_PATH, generateChainConstants, parseChainsConfig } from '../generate-chain-constants.ts';
import { type JsonRpc, environmentWithEnvFile, fetchJsonRpc, rpcUrlOf } from '../json-rpc.ts';
import { rpcVariableOfChainId } from '../test-engine/live-chains.ts';
import { errorMessage } from '../test-engine/utils.ts';
import { inspectFhetestDeployments, readFhetestDeployments } from './fhetest-deployments.ts';
import { inspectForgeStdChains } from './forge-std-chains.ts';
import {
  HOST_CONTRACTS_FAMILY,
  VENDORED_CONTRACTS_DIRECTORY,
  inspectHostContractVersions,
  liveHostsFromConfig,
  readVendoredVersions,
} from './host-contract-versions.ts';
import type { RuleDecision } from './vendoring-rules.ts';

/** Optional injected readers for network-backed LIVE rules, used by tests. */
export type LiveChainsReaders = {
  readonly registry?: RegistryReader | undefined;
  readonly rpc?: JsonRpc | undefined;
  readonly rpcUrlOf?: ((chainId: number) => string | undefined) | undefined;
};

/** Messages produced by inspectFhetestDeployments / inspectHostContractVersions when an RPC cannot be reached. */
const RPC_UNDECIDED_MESSAGE = /is not set:|is not a valid URL:|knows no RPC URL variable|the RPC of chain \d+ failed:/;

/**
 * LIVER-01: fhevm-chains.config.json matches the protocol registry main head (.1) and has unique host chain IDs
 * within each group (.2). Unreachable registry is undecided. LIVER-01.3 is decided by its prompt file.
 */
export async function decideLiver01(workspaceRoot: string, readers: LiveChainsReaders = {}): Promise<RuleDecision> {
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const configPath = chainsConfigPath(workspaceRoot);

  if (!existsSync(configPath)) {
    violations.push({
      rule: 'fhevm-chains-origin',
      subRule: 'LIVER-01.1',
      packageKey: `./${CHAINS_CONFIG_FILE}`,
      message: 'missing — run `./fhevm-npm-cli sync fhevm-chains --latest` to create it',
    });
    return { violations, undecided };
  }

  // LIVER-01.2 (unique host chain IDs) is decided by LIVER-01.2.cel; parse here only for malformed config (.1).
  try {
    parseChainsConfig(readFileSync(configPath, 'utf8'));
  } catch (error) {
    const message = errorMessage(error);
    if (!message.includes('already used by')) {
      violations.push({
        rule: 'fhevm-chains-origin',
        subRule: 'LIVER-01.1',
        packageKey: `./${CHAINS_CONFIG_FILE}`,
        message,
      });
    }
  }

  // LIVER-01.1: online comparison against the protocol registry main head.
  try {
    const report = await checkFhevmChainsOrigin({
      workspaceRoot,
      ...(readers.registry === undefined ? {} : { reader: readers.registry }),
    });
    for (const v of report.violations) {
      violations.push({ ...v, subRule: 'LIVER-01.1' });
    }
  } catch (error) {
    undecided.push(`LIVER-01.1 cannot read the protocol registry: ${errorMessage(error)}`);
  }

  return { violations, undecided };
}

/**
 * LIVER-02: deployed-address copies equal fhevm-chains.config.json: TypeScript face (.1), Solidity tables (.2),
 * and hand-written deployed-address copies (.3: DebugZamaConfig.sol, hardhat/v2/e2e/test/sepolia/addresses.ts).
 * LIVER-02.4 is decided by its prompt file.
 */
export function decideLiver02(workspaceRoot: string): RuleDecision {
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const faceKey = `./${CHAIN_CONSTANTS_FACE_PATH.join('/')}`;

  try {
    const status = generateChainConstants({ workspaceRoot, check: true });
    if (status.status !== 'identical') {
      violations.push({
        rule: 'fhevm-chains-origin',
        subRule: 'LIVER-02.1',
        packageKey: faceKey,
        message:
          status.status === 'missing'
            ? 'missing — run `./fhevm-npm-cli generate chain-constants` to create it'
            : 'differs from fhevm-chains.config.json — run `./fhevm-npm-cli generate chain-constants`',
      });
    }
  } catch (error) {
    undecided.push(`LIVER-02.1 could not render chain constants: ${errorMessage(error)}`);
  }

  const forge = inspectForgeStdChains(workspaceRoot);
  for (const v of forge.violations) {
    violations.push({ ...v, subRule: 'LIVER-02.2' });
  }

  violations.push(...inspectHandWrittenAddressCopies(workspaceRoot));

  return { violations, undecided };
}

const DEBUG_ZAMA_CONFIG_REL = 'foundry/forge-fhevm-std/pkg/src/config/DebugZamaConfig.sol';
const HH_V2_SEPOLIA_ADDRESSES_REL = 'hardhat/v2/e2e/test/sepolia/addresses.ts';

/**
 * LIVER-02.3 (LIVEI-01): compares hand-written deployed FHEVM addresses in `DebugZamaConfig.sol` and
 * `hardhat/v2/e2e/test/sepolia/addresses.ts` (when present) against `fhevm-chains.config.json`.
 */
function inspectHandWrittenAddressCopies(workspaceRoot: string): readonly Violation[] {
  const configPath = chainsConfigPath(workspaceRoot);
  if (!existsSync(configPath)) return [];

  type RawHost = { readonly id?: number; readonly contracts?: Readonly<Record<string, { readonly address?: string }>> };
  type RawChains = { readonly networks?: Readonly<Record<string, { readonly hosts?: Readonly<Record<string, RawHost>> }>> };
  let raw: RawChains;
  try {
    raw = JSON.parse(readFileSync(configPath, 'utf8')) as RawChains;
  } catch {
    return [];
  }

  const hostByChainId = new Map<
    number,
    { readonly group: string; readonly host: string; readonly contracts: Readonly<Record<string, { readonly address?: string }>> }
  >();
  for (const group of ['mainnet', 'testnet'] as const) {
    const hosts = raw.networks?.[group]?.hosts;
    if (hosts === undefined) continue;
    for (const [hostName, host] of Object.entries(hosts)) {
      if (typeof host.id === 'number' && host.contracts !== undefined) {
        hostByChainId.set(host.id, { group, host: hostName, contracts: host.contracts });
      }
    }
  }

  const violations: Violation[] = [];

  const debugConfigPath = resolve(workspaceRoot, DEBUG_ZAMA_CONFIG_REL);
  if (existsSync(debugConfigPath)) {
    const text = readFileSync(debugConfigPath, 'utf8');
    const blockRe =
      /\/\/\/\s*@dev\s+chainid\s*==\s*(\d+)\s+function\s+(_get\w+Config)\b[\s\S]*?ACLAddress:\s*(0x[0-9a-fA-F]{40})[\s\S]*?CoprocessorAddress:\s*(0x[0-9a-fA-F]{40})[\s\S]*?KMSVerifierAddress:\s*(0x[0-9a-fA-F]{40})/g;
    for (const match of text.matchAll(blockRe)) {
      const chainId = Number(match[1]);
      const fnName = match[2] ?? '';
      const entry = hostByChainId.get(chainId);
      if (entry === undefined) continue;

      const checks: readonly [string, string, string | undefined][] = [
        ['ACLAddress', match[3] ?? '', entry.contracts['acl']?.address],
        ['CoprocessorAddress', match[4] ?? '', entry.contracts['fhevmExecutor']?.address],
        ['KMSVerifierAddress', match[5] ?? '', entry.contracts['kmsVerifier']?.address],
      ];
      for (const [field, actual, expected] of checks) {
        if (expected === undefined) continue;
        if (actual.toLowerCase() !== expected.toLowerCase()) {
          violations.push({
            rule: 'fhevm-chains-origin',
            subRule: 'LIVER-02.3',
            packageKey: `./${DEBUG_ZAMA_CONFIG_REL}`,
            message: `${fnName} (chain ${chainId}, ${entry.group}.${entry.host}): ${field} is ${actual}, but fhevm-chains.config.json has ${expected}`,
          });
        }
      }
    }
  }

  const hhV2Path = resolve(workspaceRoot, HH_V2_SEPOLIA_ADDRESSES_REL);
  if (existsSync(hhV2Path)) {
    const text = readFileSync(hhV2Path, 'utf8');
    const tsChecks: readonly [string, number][] = [
      ['MainnetACLAddress', 1],
      ['TestnetACLAddress', 11155111],
    ];
    for (const [constName, chainId] of tsChecks) {
      const match = new RegExp(`export\\s+const\\s+${constName}\\s*=\\s*['"](0x[0-9a-fA-F]{40})['"]`).exec(text);
      const actual = match?.[1];
      const expected = hostByChainId.get(chainId)?.contracts['acl']?.address;
      if (actual === undefined || expected === undefined) continue;
      if (actual.toLowerCase() !== expected.toLowerCase()) {
        violations.push({
          rule: 'fhevm-chains-origin',
          subRule: 'LIVER-02.3',
          packageKey: `./${HH_V2_SEPOLIA_ADDRESSES_REL}`,
          message: `${constName} (chain ${chainId}) is ${actual}, but fhevm-chains.config.json has ${expected}`,
        });
      }
    }
  }

  return violations;
}

/**
 * LIVER-03: fhetest-deployments.json offline consistency (.1, .2) and pinned forge-fhevm-std fork blocks in
 * ALL_TESTS.json (.3) are decided by LIVER-03.1..03.3.cel. LIVER-03.4 (FHETestFixtures.sol) is undecided (LIVEI-04).
 */
export function decideLiver03(): RuleDecision {
  return {
    violations: [],
    undecided: ['LIVER-03.4 is not decided by a script yet (LIVEI-04)'],
  };
}

/**
 * LIVER-04: on-chain proof of fhetest-deployments.json: deployedAtBlock (.1), seededAtBlock (.2), CONTRACT_NAME (.3).
 * Missing/invalid RPC URL or RPC failure is undecided.
 */
export async function decideLiver04(workspaceRoot: string, readers: LiveChainsReaders = {}): Promise<RuleDecision> {
  const environment = readers.rpcUrlOf === undefined ? environmentWithEnvFile(workspaceRoot) : undefined;
  const resolveUrl =
    readers.rpcUrlOf ??
    ((chainId: number): string | undefined =>
      rpcUrlOf({ environment: environment ?? {}, variableOf: rpcVariableOfChainId, chainId }));

  const inspection = await inspectFhetestDeployments({
    deployments: readFhetestDeployments(workspaceRoot),
    rpcUrlOf: resolveUrl,
    rpcVariableOf: rpcVariableOfChainId,
    rpc: readers.rpc ?? fetchJsonRpc,
  });

  const violations: Violation[] = [];
  const undecided: string[] = [];

  for (const v of inspection.violations) {
    if (RPC_UNDECIDED_MESSAGE.test(v.message)) {
      undecided.push(`${v.packageKey}: ${v.message}`);
      continue;
    }
    if (v.message.includes('CONTRACT_NAME()')) {
      violations.push({ ...v, subRule: 'LIVER-04.3' });
    } else if (
      v.message.includes('seededAtBlock') ||
      v.message.includes('seeded value') ||
      v.message.includes('hasHandleOf')
    ) {
      violations.push({ ...v, subRule: 'LIVER-04.2' });
    } else {
      violations.push({ ...v, subRule: 'LIVER-04.1' });
    }
  }

  return { violations, undecided };
}

/**
 * LIVER-05: live host contracts report the vendored versions of the current host-contracts-cleartext generation.
 * Missing vendored version / malformed host is LIVER-05.1 (fix); on-chain version mismatch/revert is LIVER-05.2
 * (personDecides -> stop). Missing/failing RPC is undecided. LIVER-05.3 is decided by its prompt file.
 */
export async function decideLiver05(
  workspaceRoot: string,
  manifest: NpmManifest,
  readers: LiveChainsReaders = {},
): Promise<RuleDecision> {
  const current = manifest.generations?.[HOST_CONTRACTS_FAMILY]?.current;
  if (current === undefined) {
    return {
      violations: [],
      undecided: [`npm-manifest.json names no current generation of ${HOST_CONTRACTS_FAMILY}`],
    };
  }

  const environment = readers.rpcUrlOf === undefined ? environmentWithEnvFile(workspaceRoot) : undefined;
  const resolveUrl =
    readers.rpcUrlOf ??
    ((chainId: number): string | undefined =>
      rpcUrlOf({ environment: environment ?? {}, variableOf: rpcVariableOfChainId, chainId }));

  const inspection = await inspectHostContractVersions({
    hosts: liveHostsFromConfig(workspaceRoot),
    chainsConfig: JSON.parse(readFileSync(chainsConfigPath(workspaceRoot), 'utf8')) as unknown,
    vendored: readVendoredVersions({
      workspaceRoot,
      directory: resolve(workspaceRoot, current, VENDORED_CONTRACTS_DIRECTORY),
    }),
    rpcUrlOf: resolveUrl,
    rpcVariableOf: rpcVariableOfChainId,
    rpc: readers.rpc ?? fetchJsonRpc,
  });

  const violations: Violation[] = [];
  const undecided: string[] = [];

  for (const v of inspection.violations) {
    if (RPC_UNDECIDED_MESSAGE.test(v.message)) {
      undecided.push(`${v.packageKey}: ${v.message}`);
      continue;
    }
    if (v.message.startsWith('fhevm-chains.config.json ')) {
      violations.push({ ...v, subRule: 'LIVER-05.1' });
    } else {
      violations.push({ ...v, subRule: 'LIVER-05.2', personDecides: true });
    }
  }

  return { violations, undecided };
}
