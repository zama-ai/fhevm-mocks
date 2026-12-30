import type { CheckCommand, CommandContext } from '../base/command.ts';
import { inspectFoundry } from '../base/checks/foundry.ts';

export const checkFoundry: CheckCommand = (context: CommandContext) => {
  const inspection = inspectFoundry({
    workspaceRoot: context.workspaceRoot,
    manifest: context.manifest,
  });
  return {
    command: 'check foundry',
    checkedPackageKeys: ['.'],
    checkedItemLabel: 'Foundry installation(s)',
    verboseSuccesses:
      inspection.violations.length === 0 && inspection.actualVersion !== undefined
        ? [
            `forge ${inspection.actualVersion} matches npm-manifest.json#foundry.version`,
            "no package-local '.foundry-version' files",
            `${String(inspection.fmtPackageKeys.length)} Foundry project(s) inherit the shared formatting policy`,
          ]
        : undefined,
    violations: inspection.violations,
  };
};
