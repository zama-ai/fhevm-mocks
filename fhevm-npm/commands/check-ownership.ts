import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { validateOwnership } from '../base/checks/ownership.ts';
import { loadPackages } from '../base/npm.ts';

export const checkOwnership: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check ownership',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: validateOwnership(packages),
  };
};
