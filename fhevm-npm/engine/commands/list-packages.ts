import type { NpmManifest } from '../manifest.ts';
import { discoverPackageKeys } from '../base/checks/inventory.ts';
import { printPackageList } from '../base/package-list.ts';

/** What `list-packages` is asked for. */
export type ListPackagesInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  /** List the packages that git sees under the workspace root instead of the entries of the manifest. */
  readonly discovered: boolean;
};

/**
 * Prints the entries of the manifest with their kind or, with `discovered`, the key of every package.json that
 * git sees under the workspace root, one per line: the set that `check manifest-coverage` compares with the
 * manifest.
 */
export function listPackages(input: ListPackagesInput): void {
  if (!input.discovered) {
    printPackageList(input.manifest);
    return;
  }

  const keys = discoverPackageKeys(input.workspaceRoot, input.manifest);
  if (keys.length > 0) console.log(keys.join('\n'));
}
