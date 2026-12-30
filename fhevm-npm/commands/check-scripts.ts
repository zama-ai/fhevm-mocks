import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import {
  validateConfigContainment,
  validateEslintConfigs,
  validateEslintLayoutModules,
  validatePrettierConfigs,
  validateScripts,
} from '../base/checks/scripts.ts';
import { loadPackages } from '../base/npm.ts';
import { packageDirectory, toolRoot } from '../base/paths.ts';
import { gitVisibleFiles } from '../base/repository.ts';

export const checkScripts: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  const excludedRoots = [
    toolRoot,
    ...(context.manifest.inventory?.exclude ?? []).map((key: string) => packageDirectory(context.workspaceRoot, key)),
  ];
  return {
    command: 'check scripts',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) => pkg.key),
    violations: [
      ...validateScripts(packages),
      ...validatePrettierConfigs({
        workspaceRoot: context.workspaceRoot,
        packages,
      }),
      ...validateEslintConfigs(packages),
      ...validateEslintLayoutModules({
        workspaceRoot: context.workspaceRoot,
        packages,
        visibleFiles: gitVisibleFiles(context.workspaceRoot),
        excludedRoots,
      }),
      ...validateConfigContainment(packages),
    ],
  };
};
