import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/types';
import type { ConfidentialVestingWallet, TestConfidentialVestingWallet } from '../../types/ethers-contracts/index.ts';
import { network } from 'hardhat';

const connection = await network.getOrCreate();
const { ethers, fhevm } = connection;

export type Hex = `0x${string}`;

export type DeployConfidentialVestingWalletFixtureParameters = {
  readonly account: HardhatEthersSigner;
  readonly beneficiaryAddress: string;
  readonly startTimestamp: bigint;
  readonly duration: bigint;
};

export async function deployConfidentialVestingWalletFixture(
  params: DeployConfidentialVestingWalletFixtureParameters,
): Promise<TestConfidentialVestingWallet> {
  const { account, beneficiaryAddress, startTimestamp, duration } = params;

  const contractFactory = await ethers.getContractFactory('TestConfidentialVestingWallet');
  const contract = await contractFactory.connect(account).deploy(beneficiaryAddress, startTimestamp, duration);
  await contract.waitForDeployment();
  return contract;
}

export type UserDecryptReleasedParameters = {
  readonly account: HardhatEthersSigner;
  readonly tokenAddress: Hex;
  readonly vestingWallet: ConfidentialVestingWallet;
  readonly vestingWalletAddress: Hex;
};

export async function userDecryptReleased(params: UserDecryptReleasedParameters): Promise<bigint> {
  const { account, tokenAddress, vestingWallet, vestingWalletAddress } = params;

  const releasedHandled = (await vestingWallet.released(tokenAddress)) as Hex;
  return fhevm.helpers.decryptUint64({
    euint64: releasedHandled,
    contractAddress: vestingWalletAddress,
    userAddress: account.address,
  });
}
