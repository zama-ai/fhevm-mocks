import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectCommitScope } from '../base/checks/commit-scope.ts';

export const checkCommitScope: CheckCommand = (context: CommandContext) => {
  const inspection = inspectCommitScope(context.workspaceRoot);
  return {
    command: 'check commit-scope',
    checkedPackageKeys: inspection.checkedFileKeys,
    checkedItemLabel: 'changed file(s)',
    violations: inspection.violations,
  };
};
