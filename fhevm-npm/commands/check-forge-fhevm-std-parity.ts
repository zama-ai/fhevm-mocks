import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectForgeStdParity } from '../base/checks/forge-fhevm-std-parity.ts';

export const checkForgeFhevmStdParity: CheckCommand = (context: CommandContext) => {
  const inspection = inspectForgeStdParity(context.workspaceRoot);
  return {
    command: 'check forge-fhevm-std-parity',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'package tree(s)',
    verboseSuccesses: inspection.successes,
    notes: inspection.skipped,
    violations: inspection.violations,
  };
};
