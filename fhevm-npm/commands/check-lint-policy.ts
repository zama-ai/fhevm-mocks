import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectLintPolicy } from '../base/checks/lint-policy.ts';

export const checkLintPolicy: CheckCommand = (context: CommandContext) => {
  const inspection = inspectLintPolicy(context.workspaceRoot, context.manifest);
  return {
    command: 'check lint-policy',
    checkedPackageKeys: inspection.checkedPaths,
    checkedItemLabel: 'path(s)',
    violations: inspection.violations,
  };
};
