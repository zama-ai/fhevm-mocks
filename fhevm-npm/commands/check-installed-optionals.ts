import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { validateInstalledOptionals } from '../base/checks/installed-optionals.ts';
import { loadPackages } from '../base/npm.ts';

export const checkInstalledOptionals: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check installed-optionals',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: validateInstalledOptionals(packages),
  };
};
