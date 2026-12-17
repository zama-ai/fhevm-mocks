import type { CheckCommand } from '../base/command.ts';
import { safechainExclusionViolations, workflowExclusions } from '../base/checks/safechain-exclusions.ts';

export const checkSafechainExclusions: CheckCommand = (context) => ({
  command: 'check safechain-exclusions',
  checkedPackageKeys: ['./Makefile', ...workflowExclusions(context.workspaceRoot).map((value) => value.file)],
  checkedItemLabel: 'file(s)',
  violations: safechainExclusionViolations(context.workspaceRoot),
});
