import type { CheckCommand } from '../base/command.ts';
import { makefileInstallViolations } from '../base/checks/makefile-installs.ts';

export const checkMakefileInstalls: CheckCommand = (context) => ({
  command: 'check makefile-installs',
  checkedPackageKeys: ['./Makefile'],
  checkedItemLabel: 'Makefile',
  violations: makefileInstallViolations(context.workspaceRoot, context.manifest),
});
