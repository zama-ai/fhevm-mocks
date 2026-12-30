import type { Violation } from '../diagnostics.ts';
import type { FhetestDeployment } from './fhetest-deployments.ts';
import type { Chain, Test } from '../test-engine/inventory.ts';
import { FHETEST_DEPLOYMENTS_FILE } from './fhetest-deployments.ts';
import { isPlainObject } from '../test-engine/json.ts';

/**
 * The package whose fork tests read FHETest, through test/shared/FHETestFixtures.sol. Its pinned fork tests are all
 * held to the seed, those that do not read FHETest too: a pin at or after the seed costs them nothing, and the rule
 * stays one line, with no list of which suite reads what to keep in step.
 */
export const FHETEST_READER_PACKAGE = 'forge-fhevm-std';

export type InspectFhetestConsistencyInput = {
  readonly deployments: readonly FhetestDeployment[];
  /** The parsed fhevm-chains.config.json. */
  readonly chainsConfig: unknown;
  /** The tests of ALL_TESTS.json, by ID. */
  readonly tests: ReadonlyMap<string, Test>;
};

export type FhetestConsistencyInspection = {
  readonly checkedKeys: readonly string[];
  readonly violations: readonly Violation[];
};

/**
 * Offline checks of fhetest-deployments.json, alone and against the other files of the workspace:
 *
 * - Each deployment is seeded at or after the block it is deployed at.
 * - Each deployment names a group and a host of fhevm-chains.config.json, and its `chainId` is the id of that host.
 * - Each block that ALL_TESTS.json pins on a fork, for any test of forge-fhevm-std, is at or after the
 *   `seededAtBlock` of the deployment of that group and chain: before it, the fixture holds nothing.
 */
export function inspectFhetestConsistency(input: InspectFhetestConsistencyInput): FhetestConsistencyInspection {
  const hostViolations = input.deployments.flatMap((deployment: FhetestDeployment) =>
    _entryViolationsOf({
      deployment,
      chainsConfig: input.chainsConfig,
    }),
  );
  const pinViolations = [...input.tests].flatMap(([id, test]: [string, Test]) =>
    _pinViolationsOf({
      id,
      test,
      deployments: input.deployments,
    }),
  );

  return {
    checkedKeys: [
      ...input.deployments.map((deployment: FhetestDeployment) => _keyOf(deployment)),
      ...[...input.tests]
        .filter(([, test]: [string, Test]) => _pinsForgeStdFork(test))
        .map(([id]: [string, Test]) => `./ALL_TESTS.json#${id}`),
    ],
    violations: [...hostViolations, ...pinViolations],
  };
}

function _keyOf(deployment: FhetestDeployment): string {
  return `./${FHETEST_DEPLOYMENTS_FILE}#${deployment.key}`;
}

function _pinsForgeStdFork(test: Test): boolean {
  return (
    test.package === FHETEST_READER_PACKAGE && test.chains.some((chain: Chain) => _pinnedBlockOf(chain) !== undefined)
  );
}

function _pinnedBlockOf(chain: Chain): number | undefined {
  return chain.runtime === 'forge-fork' && typeof chain.block === 'number' ? chain.block : undefined;
}

////////////////////////////////////////////////////////////////////////////////
// The entry, and fhevm-chains.config.json
////////////////////////////////////////////////////////////////////////////////

type EntryViolationsInput = {
  readonly deployment: FhetestDeployment;
  readonly chainsConfig: unknown;
};

function _entryViolationsOf(input: EntryViolationsInput): readonly Violation[] {
  const { deployment } = input;
  const violation = (message: string): readonly Violation[] => [
    {
      rule: 'NR-112',
      packageKey: _keyOf(deployment),
      message,
    },
  ];

  if (deployment.seededAtBlock < deployment.deployedAtBlock) {
    return violation(
      `seededAtBlock ${String(deployment.seededAtBlock)} is before deployedAtBlock ` +
        `${String(deployment.deployedAtBlock)}: nothing is seeded before the contract exists`,
    );
  }

  const networks = isPlainObject(input.chainsConfig) ? input.chainsConfig.networks : undefined;
  const network = isPlainObject(networks) ? networks[deployment.group] : undefined;

  if (!isPlainObject(network)) return violation(`fhevm-chains.config.json has no network group ${deployment.group}`);

  const hosts = network.hosts;
  const host = isPlainObject(hosts) ? hosts[deployment.host] : undefined;

  if (!isPlainObject(host)) {
    return violation(`fhevm-chains.config.json has no host ${deployment.host} in the group ${deployment.group}`);
  }

  if (host.id !== deployment.chainId) {
    return violation(
      `chainId is ${String(deployment.chainId)}, but fhevm-chains.config.json gives ${deployment.key} the id ${String(host.id)}`,
    );
  }

  return [];
}

////////////////////////////////////////////////////////////////////////////////
// ALL_TESTS.json
////////////////////////////////////////////////////////////////////////////////

type PinViolationsInput = {
  readonly id: string;
  readonly test: Test;
  readonly deployments: readonly FhetestDeployment[];
};

function _pinViolationsOf(input: PinViolationsInput): readonly Violation[] {
  if (!_pinsForgeStdFork(input.test)) return [];

  const violations: Violation[] = [];

  for (const chain of input.test.chains) {
    const block = _pinnedBlockOf(chain);
    const deployment = input.deployments.find(
      (candidate: FhetestDeployment) => candidate.group === chain.fhevm && candidate.chainId === chain.chainid,
    );

    if (block === undefined || deployment === undefined || block >= deployment.seededAtBlock) continue;

    violations.push({
      rule: 'NR-112',
      packageKey: `./ALL_TESTS.json#${input.id}`,
      message:
        `pins block ${String(block)} on chain ${String(chain.chainid)}, before the seededAtBlock ` +
        `${String(deployment.seededAtBlock)} of ${deployment.key} in ${FHETEST_DEPLOYMENTS_FILE}: the fixture holds ` +
        'nothing there',
    });
  }

  return violations;
}
