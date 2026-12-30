// The rendering of internal/generateFheTestFixtures.ts: the constant names it takes from the aliases, and the
// inputs it refuses.
//
// Run with `npm run test:internal`.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderFheTestFixtures } from '../generateFheTestFixtures.ts';

const SENDER = '0x37AC010c1c566696326813b840319B58Bb5840E4';

type EntryInput = {
  readonly chainId: number;
  readonly sender?: string | undefined;
};

function _entry(input: EntryInput): Readonly<Record<string, unknown>> {
  return {
    chainId: input.chainId,
    address: '0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc',
    contractName: 'FHETestv2',
    sender: input.sender ?? SENDER,
    deployedAtBlock: 11772022,
    seededAtBlock: 11772023,
  };
}

const ALIASES = {
  testnet: {
    ethereum_sepolia: {
      alias: 'sepolia',
    },
    bsc_testnet: {
      alias: 'bnb_smart_chain_testnet',
    },
  },
  devnet: {
    ethereum_sepolia: {
      alias: 'sepolia',
    },
  },
};

void test('names each constant after the forge-std alias, and groups the blocks by thousands', () => {
  const output = renderFheTestFixtures({
    deployments: {
      networks: {
        testnet: {
          ethereum_sepolia: _entry({
            chainId: 11155111,
          }),
        },
      },
    },
    aliases: ALIASES,
  });

  assert.match(output, /address internal constant SENDER = 0x37AC010c1c566696326813b840319B58Bb5840E4;/);
  assert.match(output, /address internal constant SEPOLIA = 0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc;/);
  assert.match(output, /uint256 internal constant SEPOLIA_DEPLOYED_AT = 11_772_022;/);
  assert.match(output, /uint256 internal constant SEPOLIA_SEEDED_AT = 11_772_023;/);
});

void test('refuses two deployments that give one constant name', () => {
  assert.throws(
    () =>
      renderFheTestFixtures({
        deployments: {
          networks: {
            testnet: {
              ethereum_sepolia: _entry({
                chainId: 11155111,
              }),
            },
            devnet: {
              ethereum_sepolia: _entry({
                chainId: 11155111,
              }),
            },
          },
        },
        aliases: ALIASES,
      }),
    /testnet\.ethereum_sepolia and devnet\.ethereum_sepolia both give the constant SEPOLIA/,
  );
});

void test('refuses a host without an alias', () => {
  assert.throws(
    () =>
      renderFheTestFixtures({
        deployments: {
          networks: {
            testnet: {
              polygon_amoy: _entry({
                chainId: 80002,
              }),
            },
          },
        },
        aliases: ALIASES,
      }),
    /testnet\.polygon_amoy\.alias: no alias/,
  );
});

void test('refuses two different senders: the tests read one SENDER', () => {
  assert.throws(
    () =>
      renderFheTestFixtures({
        deployments: {
          networks: {
            testnet: {
              ethereum_sepolia: _entry({
                chainId: 11155111,
              }),
              bsc_testnet: _entry({
                chainId: 97,
                sender: '0x0000000000000000000000000000000000000001',
              }),
            },
          },
        },
        aliases: ALIASES,
      }),
    /different senders/,
  );
});

void test('refuses an address that is not in its checksummed form: solc refuses it in the generated file', () => {
  assert.throws(
    () =>
      renderFheTestFixtures({
        deployments: {
          networks: {
            testnet: {
              ethereum_sepolia: _entry({
                chainId: 11155111,
              }),
            },
          },
        },
        aliases: ALIASES,
        checksumOf: (address: string): string => address.toLowerCase(),
      }),
    /networks\.testnet\.ethereum_sepolia\.address: 0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc is not checksummed/,
  );
});

void test('refuses a chain id that is not a positive integer, and says it is the chain id', () => {
  assert.throws(
    () =>
      renderFheTestFixtures({
        deployments: {
          networks: {
            testnet: {
              ethereum_sepolia: _entry({
                chainId: 0,
              }),
            },
          },
        },
        aliases: ALIASES,
      }),
    /chainId: expected a chain id/,
  );
});
