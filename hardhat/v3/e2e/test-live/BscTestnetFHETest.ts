// Read-only test of the FHETest contract on BNB Smart Chain testnet (chain 97), the live chain, through the Hardhat 3
// plugin's network connection:
//
//   npm run test:bsc-testnet        (BNB_SMART_CHAIN_TESTNET_RPC_URL must be set)
//
// No address of the FHEVM stack is written here. The FHETest deployment comes from fhetest-deployments.json at the
// workspace root, the one source of truth. The relayer, the ACL, the KMS verifier and the gateway come from the
// `bscTestnet` chain of @fhevm/sdk. The on-chain proof check is the one compiled into the deployed FHETest:
// test/fheTest/deploy.sh of forge-fhevm-std built it against the ZamaConfig of the vendored @fhevm/solidity
// release-0.14.x, which knows chain 97. The test sends no transaction: it needs no wallet.
//
// The plugin gives no SDK client on a public network yet, so the test builds a decrypt-only client of @fhevm/sdk over
// the connection's provider. A decrypt-only client needs no FHE public key: the full client would also verify that key
// against a KMSGeneration contract, which chain 97 does not have.

import type { Address, Hex, PublicClient } from 'viem';
import { createFhevmDecryptClient, hasFhevmRuntimeConfig, setFhevmRuntimeConfig } from '@fhevm/sdk/viem';
import { bscTestnet } from '@fhevm/sdk/chains';
import { expect } from 'chai';
import { network } from 'hardhat';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BaseError, ContractFunctionRevertedError, createPublicClient, custom, parseAbi } from 'viem';

const DEPLOYMENTS_FILE = join(import.meta.dirname, '..', '..', '..', '..', 'fhetest-deployments.json');

/** The network group of the FHETest that this test reads: the stack whose relayer @fhevm/sdk's bscTestnet names. */
const GROUP = 'testnet';

const FHE_TEST_ABI = parseAbi([
  'function CONTRACT_NAME() view returns (string)',
  'function hasHandleOf(address account, uint8 fheType) view returns (bool)',
  'function getHandleOf(address account, uint8 fheType) view returns (bytes32)',
  'function verify(bytes32[] handlesList, bytes cleartexts, bytes decryptionProof)',
]);

/** An FheType that `initFheTest` seeds, with the value it seeds: the largest value of the type. */
type SeededValue = {
  readonly name: string;
  readonly fheType: number;
  readonly clear: bigint | boolean | string;
};

const SEEDED_VALUES: readonly SeededValue[] = [
  {
    name: 'ebool',
    fheType: 0,
    clear: true,
  },
  {
    name: 'euint8',
    fheType: 2,
    clear: 2n ** 8n - 1n,
  },
  {
    name: 'euint16',
    fheType: 3,
    clear: 2n ** 16n - 1n,
  },
  {
    name: 'euint32',
    fheType: 4,
    clear: 2n ** 32n - 1n,
  },
  {
    name: 'euint64',
    fheType: 5,
    clear: 2n ** 64n - 1n,
  },
  {
    name: 'euint128',
    fheType: 6,
    clear: 2n ** 128n - 1n,
  },
  {
    name: 'eaddress',
    fheType: 7,
    clear: '0xffffffffffffffffffffffffffffffffffffffff',
  },
  {
    name: 'euint256',
    fheType: 8,
    clear: 2n ** 256n - 1n,
  },
];

/** One clear value of a public decryption, as the test reads it. */
type ClearValue = {
  readonly value: unknown;
};

/** The fields of an entry of fhetest-deployments.json that this test reads. */
type FhetestDeployment = {
  readonly chainId: number;
  readonly address: Address;
  readonly contractName: string;
  readonly sender: Address;
};

/**
 * The FHETest deployment of the group on the chain, from fhetest-deployments.json. Fails when the file has none.
 */
function _fhetestDeployment(chainId: number): FhetestDeployment {
  const document = JSON.parse(readFileSync(DEPLOYMENTS_FILE, 'utf8')) as {
    readonly networks: Readonly<Record<string, Readonly<Record<string, FhetestDeployment>>>>;
  };
  const hosts = Object.values(document.networks[GROUP] ?? {});
  const deployment = hosts.find((host: FhetestDeployment) => host.chainId === chainId);

  if (deployment === undefined)
    throw new Error(`fhetest-deployments.json has no ${GROUP} deployment on chain ${String(chainId)}`);

  return deployment;
}

/**
 * Whether the error of a call says the contract reverted. A timeout, a rate limit or a network error is not a
 * revert: it would make a refused forged proof pass for the wrong reason.
 */
function _isRevert(error: unknown): boolean {
  if (!(error instanceof BaseError)) return false;

  const reverted = error.walk((cause: unknown) => cause instanceof ContractFunctionRevertedError);

  return reverted !== null || /execution reverted/i.test(error.message);
}

type ReadHandlesInput = {
  readonly publicClient: PublicClient;
  readonly deployment: FhetestDeployment;
};

/**
 * The handle that FHETest holds for the sender, for each seeded type, in the order of SEEDED_VALUES.
 */
async function _readHandles(input: ReadHandlesInput): Promise<readonly Hex[]> {
  const handles: Hex[] = [];

  for (const seeded of SEEDED_VALUES) {
    handles.push(
      await input.publicClient.readContract({
        address: input.deployment.address,
        abi: FHE_TEST_ABI,
        functionName: 'getHandleOf',
        args: [input.deployment.sender, seeded.fheType],
      }),
    );
  }

  return handles;
}

/**
 * The clear value of the SDK as the test compares it: an address in lower case.
 */
function _comparable(value: unknown): unknown {
  return typeof value === 'string' ? value.toLowerCase() : value;
}

// One connection per run, as the other e2e suites share theirs; `--network bscTestnet` selects it.
const connection = await network.getOrCreate();

describe('BNB Smart Chain testnet: FHETest, read only', function () {
  // A live chain and the real relayer: one call can take seconds.
  this.timeout(120_000);

  let publicClient: PublicClient;
  let deployment: FhetestDeployment;
  let handles: readonly Hex[];

  before(async function () {
    publicClient = createPublicClient({
      transport: custom(connection.provider),
    });

    const chainId = await publicClient.getChainId();

    expect(chainId, 'run with --network bscTestnet').to.equal(bscTestnet.id);

    deployment = _fhetestDeployment(chainId);
    handles = await _readHandles({
      publicClient,
      deployment,
    });
  });

  it('the plugin sees a public network, not a cleartext one', function () {
    expect(connection.fhevm.isCleartext).to.equal(false);
  });

  it('FHETest is the deployment that fhetest-deployments.json records', async function () {
    const name = await publicClient.readContract({
      address: deployment.address,
      abi: FHE_TEST_ABI,
      functionName: 'CONTRACT_NAME',
    });

    expect(name).to.equal(deployment.contractName);
  });

  it('holds a handle of each seeded type for the sender, made on chain 97', async function () {
    for (const [index, seeded] of SEEDED_VALUES.entries()) {
      const has = await publicClient.readContract({
        address: deployment.address,
        abi: FHE_TEST_ABI,
        functionName: 'hasHandleOf',
        args: [deployment.sender, seeded.fheType],
      });
      const handle = handles[index] ?? '0x';

      expect(has, `hasHandleOf(sender, ${seeded.name})`).to.equal(true);

      // Bytes 22 to 29 of a handle are the chain id, byte 30 the FheType.
      expect(BigInt(`0x${handle.slice(2 + 44, 2 + 60)}`), `chain id in the ${seeded.name} handle`).to.equal(97n);
      expect(Number.parseInt(handle.slice(2 + 60, 2 + 62), 16), `FheType in the ${seeded.name} handle`).to.equal(
        seeded.fheType,
      );
    }
  });

  it('public decryption through the relayer gives the seeded values, and the chain accepts its proof', async function () {
    if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({});

    const client = createFhevmDecryptClient({
      publicClient,
      chain: bscTestnet,
    });

    await client.ready;

    const result = await client.decryptPublicValuesWithSignatures({
      encryptedValues: handles,
    });

    expect(result.clearValues.map((value: ClearValue) => _comparable(value.value))).to.deep.equal(
      SEEDED_VALUES.map((seeded: SeededValue) => _comparable(seeded.clear)),
    );

    // FHETest.verify runs FHE.checkSignatures: the KMS verifier on chain 97 checks the proof. A call, not a
    // transaction: a revert fails the test.
    const verifyArgs = [
      handles,
      result.checkSignaturesArgs.abiEncodedCleartexts,
      result.checkSignaturesArgs.decryptionProof,
    ] as const;

    await publicClient.simulateContract({
      address: deployment.address,
      abi: FHE_TEST_ABI,
      functionName: 'verify',
      args: verifyArgs,
    });

    // The same handles and proof, with the first clear value (the ebool, true) replaced by 0: the chain refuses it,
    // so the call above proved something.
    const cleartexts = result.checkSignaturesArgs.abiEncodedCleartexts;
    const forged: Hex = `0x${'0'.repeat(64)}${cleartexts.slice(2 + 64)}`;
    let failure: unknown;

    expect(forged).to.not.equal(cleartexts);

    try {
      await publicClient.simulateContract({
        address: deployment.address,
        abi: FHE_TEST_ABI,
        functionName: 'verify',
        args: [handles, forged, result.checkSignaturesArgs.decryptionProof],
      });
    } catch (error) {
      failure = error;
    }

    expect(failure, 'verify with a forged clear value must fail').to.not.equal(undefined);
    expect(_isRevert(failure), `verify with a forged clear value must revert, not: ${String(failure)}`).to.equal(true);
  });
});
