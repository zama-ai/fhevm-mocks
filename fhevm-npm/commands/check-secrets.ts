import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectSecrets } from '../base/checks/secrets.ts';

/**
 * QAR-14b: no file of the repository holds a secret or a private address, except the values that
 * accepted-secrets.config.json lists.
 * Read-only, like every check.
 */
export const checkSecrets: CheckCommand = (context: CommandContext) => {
  const inspection = inspectSecrets(context.workspaceRoot);

  return {
    command: 'check secrets',
    checkedPackageKeys: inspection.checkedFiles,
    checkedItemLabel: 'file(s)',
    verboseSuccesses: inspection.acceptedHits,
    violations: inspection.violations,
  };
};
