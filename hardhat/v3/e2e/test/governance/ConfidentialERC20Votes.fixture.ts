/* eslint-disable no-unexpected-multiline */
import type { HardhatEthersSigner } from '@nomicfoundation/hardhat-ethers/types';
import type { TestConfidentialERC20Votes } from '../../types/ethers-contracts/index.ts';
import { network } from 'hardhat';

const connection = await network.getOrCreate();
const { ethers, fhevm } = connection;

export type Hex = `0x${string}`;

export async function deployConfidentialERC20Votes(account: HardhatEthersSigner): Promise<TestConfidentialERC20Votes> {
  const contractFactory = await ethers.getContractFactory('TestConfidentialERC20Votes');
  const contract = await contractFactory
    .connect(account)
    .deploy(
      await account.getAddress(),
      'CompoundZama',
      'CONFIDENTIAL_ERC20_VOTES',
      '1.0',
      ethers.parseUnits('10000000', 6),
    );
  await contract.waitForDeployment();
  return contract;
}

export type TransferTokensAndDelegateParameters = {
  readonly owner: HardhatEthersSigner;
  readonly delegator: HardhatEthersSigner;
  readonly delegateeAddress: string;
  readonly transferAmount: bigint;
  readonly confidentialERC20Votes: TestConfidentialERC20Votes;
  readonly confidentialERC20VotesAddress: Hex;
};

export async function transferTokensAndDelegate(params: TransferTokensAndDelegateParameters): Promise<void> {
  const { owner, delegator, delegateeAddress, transferAmount, confidentialERC20Votes, confidentialERC20VotesAddress } =
    params;

  const encryptedTransferAmount = await fhevm.helpers.encryptUint64({
    value: transferAmount,
    contractAddress: confidentialERC20VotesAddress,
    userAddress: await owner.getAddress(),
  });
  const transferHandle = encryptedTransferAmount.externalEuint64;

  let tx = await confidentialERC20Votes
    .connect(owner)
    ['transfer(address,bytes32,bytes)'](
      await delegator.getAddress(),
      transferHandle,
      encryptedTransferAmount.inputProof,
    );
  await tx.wait();

  tx = await confidentialERC20Votes.connect(delegator).delegate(delegateeAddress);
  await tx.wait();
}

export async function userDecryptCurrentVotes(
  account: HardhatEthersSigner,
  confidentialERC20Votes: TestConfidentialERC20Votes,
  confidentialERC20VotesAddress: Hex,
): Promise<bigint> {
  const voteHandle = (await confidentialERC20Votes.getCurrentVotes(await account.getAddress())) as Hex;
  return fhevm.helpers.decryptUint64({
    euint64: voteHandle,
    contractAddress: confidentialERC20VotesAddress,
    userAddress: account.address,
  });
}

export type UserDecryptPriorVotesParameters = {
  readonly account: HardhatEthersSigner;
  readonly blockNumber: number;
  readonly confidentialERC20Votes: TestConfidentialERC20Votes;
  readonly confidentialERC20VotesAddress: Hex;
};

export async function userDecryptPriorVotes(params: UserDecryptPriorVotesParameters): Promise<bigint> {
  const { account, blockNumber, confidentialERC20Votes, confidentialERC20VotesAddress } = params;

  const voteHandle = (await confidentialERC20Votes.getPriorVotes(await account.getAddress(), blockNumber)) as Hex;
  return fhevm.helpers.decryptUint64({
    euint64: voteHandle,
    contractAddress: confidentialERC20VotesAddress,
    userAddress: account.address,
  });
}
