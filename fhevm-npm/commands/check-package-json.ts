import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { sortPackageJson, validatePackageJson } from '../base/checks/package-json.ts';
import { loadPackages } from '../base/npm.ts';

export const checkPackageJson: CheckCommand = (context: CommandContext) => {
  let packages = loadPackages(context.workspaceRoot, context.manifest);
  if (context.sortPackageJson === true) {
    for (const file of sortPackageJson(packages)) console.log(`✅ Sorted ${file}`);
    packages = loadPackages(context.workspaceRoot, context.manifest);
  }
  return {
    command: 'check package-json',
    checkedPackageKeys: packages.map((pkg: LoadedPackage) =>
      pkg.key === '.' ? './package.json' : `${pkg.key}/package.json`,
    ),
    checkedItemLabel: 'package.json file(s)',
    violations: validatePackageJson(packages, context.manifest.packageJson),
  };
};
