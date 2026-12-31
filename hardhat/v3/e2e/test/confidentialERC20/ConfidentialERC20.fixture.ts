import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/types';
import type { IConfidentialERC20, TestConfidentialERC20Mintable } from '../../types/ethers-contracts/index.ts';
import { network } from 'hardhat';

const connection = await network.getOrCreate();
const { ethers, fhevm } = connection;

export type Hex = `0x${string}`;

export type DeployConfidentialERC20FixtureParameters = {
  readonly account: HardhatEthersSigner;
  readonly name: string;
  readonly symbol: string;
  readonly ownerAddress: string;
};

export async function deployConfidentialERC20Fixture(
  params: DeployConfidentialERC20FixtureParameters,
): Promise<TestConfidentialERC20Mintable> {
  const { account, name, symbol, ownerAddress } = params;

  const contractFactory = await ethers.getContractFactory('TestConfidentialERC20Mintable');
  const contract = await contractFactory.connect(account).deploy(name, symbol, ownerAddress);
  await contract.waitForDeployment();
  return contract;
}

export type UserDecryptAllowanceParameters = {
  readonly account: HardhatEthersSigner;
  readonly spender: HardhatEthersSigner;
  readonly token: IConfidentialERC20;
  readonly tokenAddress: Hex;
};

export async function userDecryptAllowance(params: UserDecryptAllowanceParameters): Promise<bigint> {
  const { account, spender, token, tokenAddress } = params;

  const allowanceHandle = (await token.allowance(account, spender)) as Hex;
  return fhevm.helpers.decryptUint64({
    euint64: allowanceHandle,
    contractAddress: tokenAddress,
    userAddress: account.address,
  });
}

export async function userDecryptBalance(
  account: HardhatEthersSigner,
  token: IConfidentialERC20,
  tokenAddress: Hex,
): Promise<bigint> {
  const balanceHandle = (await token.balanceOf(account)) as Hex;
  return fhevm.helpers.decryptUint64({
    euint64: balanceHandle,
    contractAddress: tokenAddress,
    userAddress: account.address,
  });
}
