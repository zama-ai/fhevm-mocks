import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectForgeStdChains } from '../base/checks/forge-std-chains.ts';

/**
 * Checks that `StdFhevmChains.sol` agrees with `fhevm-chains.config.json`.
 */
export const checkForgeStdChains: CheckCommand = (context: CommandContext) => {
  // Reads StdFhevmChains.sol and fhevm-chains.config.json only; the manifest in the context is not used.
  const inspection = inspectForgeStdChains(context.workspaceRoot);
  return {
    command: 'check forge-std-chains',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'chain(s)',
    violations: inspection.violations,
  };
};
