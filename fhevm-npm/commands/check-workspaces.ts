import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { validateWorkspaces } from '../base/checks/workspaces.ts';
import { loadPackages } from '../base/npm.ts';

export const checkWorkspaces: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check workspaces',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: validateWorkspaces(packages),
  };
};
