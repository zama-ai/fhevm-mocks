import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import { checkFhevmChainsOrigin } from '../../commands/check-fhevm-chains-origin.ts';
import type { Violation } from '../diagnostics.ts';
import { CHAINS_CONFIG_FILE, type RegistryReader, chainsConfigPath } from '../fhevm-chains.ts';
import { CHAIN_CONSTANTS_FACE_PATH, generateChainConstants, parseChainsConfig } from '../generate-chain-constants.ts';
import { type JsonRpc, environmentWithEnvFile, fetchJsonRpc, rpcUrlOf } from '../json-rpc.ts';
import { loadInventory } from '../test-engine/inventory.ts';
import { rpcVariableOfChainId } from '../test-engine/live-chains.ts';
import { errorMessage } from '../test-engine/utils.ts';
import { inspectFhetestConsistency } from './fhetest-consistency.ts';
import { inspectFhetestDeployments, readFhetestDeployments } from './fhetest-deployments.ts';
import { inspectForgeStdChains } from './forge-std-chains.ts';
import {
  HOST_CONTRACTS_FAMILY,
  LIVE_HOSTS,
  VENDORED_CONTRACTS_DIRECTORY,
  inspectHostContractVersions,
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
 * LIVER-02: deployed-address copies equal fhevm-chains.config.json: TypeScript face (.1) and Solidity tables (.2).
 * LIVER-02.3 (other hand-written copies) is undecided (LIVEI-02); LIVER-02.4 is decided by its prompt file.
 */
export function decideLiver02(workspaceRoot: string): RuleDecision {
  const violations: Violation[] = [];
  const undecided: string[] = ['LIVER-02.3 is not decided by a script yet (LIVEI-01)'];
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

  return { violations, undecided };
}

/**
 * LIVER-03: fhetest-deployments.json offline consistency: block order (.1), chains config match (.2), and pinned
 * forge-fhevm-std fork blocks in ALL_TESTS.json (.3). LIVER-03.4 (FHETestFixtures.sol) is undecided (LIVEI-06).
 */
export function decideLiver03(workspaceRoot: string): RuleDecision {
  const inventory = loadInventory({
    inventoryFile: join(workspaceRoot, 'ALL_TESTS.json'),
    schemaFile: undefined,
  });
  const inspection = inspectFhetestConsistency({
    deployments: readFhetestDeployments(workspaceRoot),
    chainsConfig: JSON.parse(readFileSync(chainsConfigPath(workspaceRoot), 'utf8')) as unknown,
    tests: inventory.tests,
  });

  // LIVER-03.1 and LIVER-03.2 are decided by LIVER-03.1.cel and LIVER-03.2.cel; this decides LIVER-03.3 (ALL_TESTS.json).
  const violations: Violation[] = inspection.violations
    .filter((v) => v.packageKey.startsWith('./ALL_TESTS.json#'))
    .map((v) => ({ ...v, subRule: 'LIVER-03.3' }));

  return {
    violations,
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
    hosts: LIVE_HOSTS,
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
