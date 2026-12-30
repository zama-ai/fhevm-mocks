import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectInventory } from '../base/checks/inventory.ts';

export const checkManifestCoverage: CheckCommand = (context: CommandContext) => {
  const inspection = inspectInventory(context.workspaceRoot, context.manifest);
  return {
    command: 'check manifest-coverage',
    checkedPackageKeys: inspection.checkedPackageKeys,
    violations: inspection.violations,
  };
};
