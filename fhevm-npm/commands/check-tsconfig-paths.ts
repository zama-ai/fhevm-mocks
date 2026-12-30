import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectTsconfigPaths } from '../base/checks/tsconfig-paths.ts';

export const checkTsconfigPaths: CheckCommand = (context: CommandContext) => {
  const inspection = inspectTsconfigPaths(context.workspaceRoot, context.manifest);
  return {
    command: 'check tsconfig-paths',
    checkedPackageKeys: inspection.checkedConfigKeys,
    checkedItemLabel: 'tsconfig(s)',
    verboseSuccesses: inspection.successfulClaims,
    violations: inspection.violations,
  };
};
