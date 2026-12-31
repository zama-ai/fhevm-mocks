import type { FHECounterUserDecrypt, FHECounterUserDecrypt__factory } from '../../types/ethers-contracts/index.ts';
import type { Accounts, Signers } from '../utils/signers.ts';
import { timestampNow } from '@fhevm/hardhat-plugin-v3';
import { expect } from 'chai';
import { network } from 'hardhat';
import { getAccounts, getSigners } from '../utils/signers.ts';

const connection = await network.getOrCreate();
const { ethers, fhevm } = connection;

type Hex = `0x${string}`;

async function _deployFixture(): Promise<{
  readonly fheCounterContract: FHECounterUserDecrypt;
  readonly fheCounterContractAddress: Hex;
}> {
  const factory: FHECounterUserDecrypt__factory = await ethers.getContractFactory('FHECounterUserDecrypt');
  const fheCounterContract = (await factory.deploy()) as FHECounterUserDecrypt;
  const fheCounterContractAddress = (await fheCounterContract.getAddress()) as Hex;

  return {
    fheCounterContract,
    fheCounterContractAddress,
  };
}

describe('FHECounterUserDecrypt', function () {
  let signers: Signers;
  let accounts: Accounts;
  let fheCounterContract: FHECounterUserDecrypt;
  let fheCounterContractAddress: Hex;

  before(async function () {
    signers = await getSigners(connection);
    accounts = getAccounts();
  });

  beforeEach(async () => {
    // Check whether the tests are running against an FHEVM mock environment
    if (!fhevm.isCleartext) {
      throw new Error(`This hardhat test suite can only run on a cleartext node`);
    }

    ({ fheCounterContract, fheCounterContractAddress } = await _deployFixture());
  });

  it('increment the counter by 1 multiple times - userDecrypt multiple values', async function () {
    const encryptedOne = await fhevm.helpers.encryptUint32({
      value: 1,
      contractAddress: fheCounterContractAddress,
      userAddress: signers.alice.address,
    });
    const encryptedOneHandle = encryptedOne.externalEuint32;

    let tx = await fheCounterContract.connect(signers.alice).increment(encryptedOneHandle, encryptedOne.inputProof);
    await tx.wait();

    const encryptedCountAfterInc1 = (await fheCounterContract.getCount()) as Hex;

    tx = await fheCounterContract.connect(signers.alice).increment(encryptedOneHandle, encryptedOne.inputProof);
    await tx.wait();

    const encryptedCountAfterInc2 = (await fheCounterContract.getCount()) as Hex;

    const clearCountAfterInc1 = await fhevm.helpers.decryptUint32({
      euint32: encryptedCountAfterInc1,
      contractAddress: fheCounterContractAddress,
      userAddress: accounts.alice.address,
    });
    const clearCountAfterInc2 = await fhevm.helpers.decryptUint32({
      euint32: encryptedCountAfterInc2,
      contractAddress: fheCounterContractAddress,
      userAddress: accounts.alice.address,
    });

    const transportKeyPairAlice = await fhevm.client.generateTransportKeyPair();

    const startTimestamp = timestampNow();
    const durationDays = 365;

    const signedPermitAlice = await fhevm.client.signLegacyDecryptionPermit({
      contractAddresses: [fheCounterContractAddress],
      // 3 seconds in the past: the node checks the start against its latest block, not the wall clock.
      startTimestamp: startTimestamp - 3,
      // The legacy API measured validity in days; `@fhevm/sdk` takes seconds.
      durationSeconds: durationDays * 24 * 60 * 60,
      signerAddress: accounts.alice.address,
      signer: accounts.alice,
      transportKeyPair: transportKeyPairAlice,
    });

    // Test multiple decryptions — results come back positionally, in pair order.
    const [decrypted1, decrypted2] = await fhevm.client.decryptValuesFromPairs({
      pairs: [
        {
          encryptedValue: encryptedCountAfterInc1,
          contractAddress: fheCounterContractAddress,
        },
        {
          encryptedValue: encryptedCountAfterInc2,
          contractAddress: fheCounterContractAddress,
        },
      ],
      transportKeyPair: transportKeyPairAlice,
      signedPermit: signedPermitAlice,
    });

    expect(clearCountAfterInc1).to.eq(1n);
    expect(clearCountAfterInc2).to.eq(2n);
    expect(decrypted1?.value).to.eq(1n);
    expect(decrypted2?.value).to.eq(2n);
  });

  // A node answers a read-only call with the timestamp of its latest block. A permit that starts at
  // the wall-clock second is then in the future of the node as soon as that second has passed.
  it('userDecrypt works when the wall clock is ahead of the latest block', async function () {
    const encryptedOne = await fhevm.helpers.encryptUint32({
      value: 1,
      contractAddress: fheCounterContractAddress,
      userAddress: signers.alice.address,
    });

    const tx = await fheCounterContract
      .connect(signers.alice)
      .increment(encryptedOne.externalEuint32, encryptedOne.inputProof);
    await tx.wait();

    const encryptedCount = (await fheCounterContract.getCount()) as Hex;

    // Let the wall clock move to a later second than the block of the increment.
    await new Promise<void>((resolve: () => void) => setTimeout(resolve, 1500));

    const clearCount = await fhevm.helpers.decryptUint32({
      euint32: encryptedCount,
      contractAddress: fheCounterContractAddress,
      userAddress: accounts.alice.address,
    });

    expect(clearCount).to.eq(1n);
  });
});
