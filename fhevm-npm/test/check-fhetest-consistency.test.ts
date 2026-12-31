import type { FhetestDeployment } from '../base/checks/fhetest-deployments.ts';
import type { Violation } from '../base/diagnostics.ts';
import type { Chain, Test } from '../base/test-engine/inventory.ts';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { FHETEST_READER_PACKAGE, inspectFhetestConsistency } from '../base/checks/fhetest-consistency.ts';
import { readFhetestDeployments } from '../base/checks/fhetest-deployments.ts';
import { loadInventory } from '../base/test-engine/inventory.ts';
import { defined } from '../base/defined.ts';

const DEPLOYMENT: FhetestDeployment = {
  key: 'testnet.ethereum_sepolia',
  group: 'testnet',
  host: 'ethereum_sepolia',
  chainId: 11155111,
  address: '0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc',
  contractName: 'FHETestv2',
  sender: '0x37AC010c1c566696326813b840319B58Bb5840E4',
  deployedAtBlock: 100,
  seededAtBlock: 101,
};

const CHAINS_CONFIG = {
  networks: {
    testnet: {
      hosts: {
        ethereum_sepolia: {
          id: 11155111,
        },
      },
    },
  },
};

type ForkTestInput = {
  // eslint-disable-next-line fhevm-devex/no-null-type
  readonly block: number | null | undefined;
  readonly package?: string | undefined;
  readonly fhevm?: Chain['fhevm'] | undefined;
};

function _forkTest(input: ForkTestInput): Test {
  return {
    command: 'true',
    package: input.package ?? 'forge-fhevm-std',
    ci: false,
    chains: [
      {
        chainid: 11155111,
        fhevm: input.fhevm ?? 'testnet',
        runtime: 'forge-fork',
        block: input.block,
      },
    ],
  };
}

type InspectInput = {
  readonly deployment?: Partial<FhetestDeployment> | undefined;
  readonly test?: Test | undefined;
};

function _inspect(input: InspectInput): readonly string[] {
  const tests = new Map<string, Test>();

  if (input.test !== undefined) tests.set('test-x', input.test);

  return inspectFhetestConsistency({
    deployments: [
      {
        ...DEPLOYMENT,
        ...input.deployment,
      },
    ],
    chainsConfig: CHAINS_CONFIG,
    tests,
  }).violations.map((violation: Violation) => violation.message);
}

void test('a deployment on a known host, and a pin at seededAtBlock, pass', () => {
  assert.deepEqual(
    _inspect({
      test: _forkTest({
        block: 101,
      }),
    }),
    [],
  );
});

void test('a pin one block before seededAtBlock fails', () => {
  const messages = _inspect({
    test: _forkTest({
      block: 100,
    }),
  });

  assert.equal(messages.length, 1);
  assert.match(defined(messages[0]), /pins block 100 on chain 11155111, before the seededAtBlock 101/);
});

void test('a pin of another package, of another group, or not yet found, is not held to the fixture', () => {
  for (const pinned of [
    _forkTest({
      block: 1,
      package: 'host-contracts-cleartext',
    }),
    _forkTest({
      block: 1,
      fhevm: 'devnet',
    }),
    _forkTest({
      block: null,
    }),
  ]) {
    assert.deepEqual(
      _inspect({
        test: pinned,
      }),
      [],
    );
  }
});

void test('a chainId that differs from the host id of the chains config fails', () => {
  assert.match(
    _inspect({
      deployment: {
        chainId: 1,
      },
    }).join('\n'),
    /chainId is 1, but fhevm-chains\.config\.json gives testnet\.ethereum_sepolia the id 11155111/,
  );
});

void test('a host or a group that the chains config does not have fails', () => {
  assert.match(
    _inspect({
      deployment: {
        host: 'polygon',
        key: 'testnet.polygon',
      },
    }).join('\n'),
    /no host polygon in the group testnet/,
  );
  assert.match(
    _inspect({
      deployment: {
        group: 'mainnet',
        key: 'mainnet.ethereum_sepolia',
      },
    }).join('\n'),
    /no network group mainnet/,
  );
});

void test('a seededAtBlock before deployedAtBlock fails offline: nothing is seeded before the contract exists', () => {
  assert.match(
    _inspect({
      deployment: {
        deployedAtBlock: 101,
        seededAtBlock: 100,
      },
    }).join('\n'),
    /seededAtBlock 100 is before deployedAtBlock 101/,
  );
});

void test('the workspace: each deployment has at least one forge-std test pinned on its chain', () => {
  // Without one, a renamed package or group would leave the pin check nothing to compare, and it would pass.
  const root = join(import.meta.dirname, '..', '..');
  const deployments = readFhetestDeployments(root);
  const tests = [
    ...loadInventory({
      inventoryFile: join(root, 'ALL_TESTS.json'),
      schemaFile: undefined,
    }).tests.values(),
  ];
  const unpinned = deployments.filter(
    (deployment: FhetestDeployment) =>
      !tests.some(
        (candidate: Test) =>
          candidate.package === FHETEST_READER_PACKAGE &&
          candidate.chains.some(
            (chain: Chain) =>
              chain.runtime === 'forge-fork' &&
              typeof chain.block === 'number' &&
              chain.fhevm === deployment.group &&
              chain.chainid === deployment.chainId,
          ),
      ),
  );

  assert.deepEqual(
    unpinned.map((deployment: FhetestDeployment) => deployment.key),
    [],
  );
});
