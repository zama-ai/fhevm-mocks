import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { validateDependencies } from '../base/checks/dependencies.ts';
import { loadPackages } from '../base/npm.ts';

export const checkDependencies: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check dependencies',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: validateDependencies(context.workspaceRoot, context.manifest, packages),
  };
};
