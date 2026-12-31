import type { HardhatRuntimeEnvironment } from 'hardhat/types/hre';
import type { NewTaskActionFunction, TaskArguments } from 'hardhat/types/tasks';

const accounts: NewTaskActionFunction = async (_args: TaskArguments, hre: HardhatRuntimeEnvironment) => {
  const connection = await hre.network.create();
  const wallets = await connection.viem.getWalletClients();
  for (const wallet of wallets) console.log(wallet.account.address);
};

export default accounts;
