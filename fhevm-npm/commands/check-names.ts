import type { CheckCommand, CommandContext } from '../base/command.ts';
import { packageJsonKey, validatePackageNames } from '../base/checks/package-names.ts';
import { loadPackages } from '../base/npm.ts';

export const checkNames: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  return {
    command: 'check names',
    checkedPackageKeys: packages.map(packageJsonKey),
    violations: validatePackageNames(packages),
  };
};
