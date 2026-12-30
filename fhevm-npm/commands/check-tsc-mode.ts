import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectTscMode } from '../base/checks/tsc-mode.ts';

export const checkTscMode: CheckCommand = (context: CommandContext) => {
  const inspection = inspectTscMode(context.workspaceRoot, context.manifest);
  return {
    command: 'check tsc-mode',
    checkedPackageKeys: inspection.checkedInvocationKeys,
    checkedItemLabel: 'tsc invocation(s)',
    verboseSuccesses: inspection.successfulInvocations,
    violations: inspection.violations,
  };
};
