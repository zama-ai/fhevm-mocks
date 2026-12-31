import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/types';
import type { TestConfidentialVestingWalletCliff } from '../../types/ethers-contracts/index.ts';
import { network } from 'hardhat';

const { ethers } = await network.getOrCreate();

export type DeployConfidentialVestingWalletCliffFixtureParameters = {
  readonly account: HardhatEthersSigner;
  readonly beneficiaryAddress: string;
  readonly startTimestamp: bigint;
  readonly duration: bigint;
  readonly cliffSeconds: bigint;
};

export async function deployConfidentialVestingWalletCliffFixture(
  params: DeployConfidentialVestingWalletCliffFixtureParameters,
): Promise<TestConfidentialVestingWalletCliff> {
  const { account, beneficiaryAddress, startTimestamp, duration, cliffSeconds } = params;

  const contractFactory = await ethers.getContractFactory('TestConfidentialVestingWalletCliff');
  const contract = await contractFactory
    .connect(account)
    .deploy(beneficiaryAddress, startTimestamp, duration, cliffSeconds);
  await contract.waitForDeployment();
  return contract;
}
