import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { validateLockfileExtraneous } from '../base/checks/extraneous.ts';
import { loadPackages } from '../base/npm.ts';

export const checkExtraneous: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check extraneous',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: validateLockfileExtraneous(packages),
  };
};
