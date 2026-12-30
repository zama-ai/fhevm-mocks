import type { NpmManifest } from '../manifest.ts';
import { printPackageList } from '../base/package-list.ts';

export function listPackages(manifest: NpmManifest): void {
  printPackageList(manifest);
}
