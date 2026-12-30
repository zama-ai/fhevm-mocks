import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectPublishedFiles } from '../base/checks/published-files.ts';

export const checkPublishedFiles: CheckCommand = (context: CommandContext) => {
  const inspection = inspectPublishedFiles(context.workspaceRoot, context.manifest);
  return {
    command: 'check published-files',
    checkedPackageKeys: inspection.checkedPackageKeys,
    checkedItemLabel: 'published payload(s)',
    violations: inspection.violations,
  };
};
