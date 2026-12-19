import { syncPackageJson } from '../base/checks/package-json.ts';
import type { CommandReport } from '../base/diagnostics.ts';
import { loadPackages } from '../base/npm.ts';
import type { NpmManifest } from '../manifest.ts';

export type SyncPackageJsonCommandInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly check: boolean;
};

export function syncPackageJsonCommand(input: SyncPackageJsonCommandInput): CommandReport {
  const packages = loadPackages(input.workspaceRoot, input.manifest);
  const { sorted, violations } = syncPackageJson(packages, { manifest: input.manifest, check: input.check });
  for (const file of sorted) console.log(`✅ Sorted ${file}`);
  return {
    command: input.check ? 'sync package-json --check' : 'sync package-json',
    checkedPackageKeys: packages.map((pkg) => (pkg.key === '.' ? './package.json' : `${pkg.key}/package.json`)),
    checkedItemLabel: 'package.json file(s)',
    violations,
  };
}
