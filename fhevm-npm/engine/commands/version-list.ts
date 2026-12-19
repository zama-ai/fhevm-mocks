import type { NpmManifest } from '../manifest.ts';
import { celFacts } from '../base/cel/facts.ts';
import { loadPackages } from '../base/npm.ts';
import {
  type NpmjsCheckedEntry,
  checkNpmjs,
  formatCheckedPackageVersions,
  formatPackageVersions,
  packageVersionEntries,
  withCentralVersions,
} from '../base/package-versions.ts';
import { derivedPlaces, formatDerivedPlaces } from '../base/version-places.ts';
import { loadVersions } from '../base/versions.ts';

export type VersionListOptions = {
  readonly checkNpmjs: boolean;
  /** Machine-readable output: the entries as a JSON array, with the npmjs fields when they were fetched. */
  readonly json: boolean;
  /** Each derived place of each package (VERSD-02) instead of one row per package. */
  readonly places: boolean;
};

/** The header line of the table: the branch release line (VERSD-05) and its release branch, or why it is absent. */
export function releaseLineHeader(workspaceRoot: string, manifest: NpmManifest): string {
  const facts = celFacts(workspaceRoot, manifest) as {
    readonly releaseLine?: string;
    readonly releaseLineNote?: string;
  };
  return facts.releaseLine === undefined
    ? `Branch release line: none (${String(facts.releaseLineNote)})`
    : `Branch release line: ${facts.releaseLine} (release branch release/${facts.releaseLine}.x)`;
}

// `version list`: every published payload with its central version (sdk/versions.json) beside the
// derived package.json one, its channels, and with --check-npmjs what the registry holds.
export async function versionList(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: VersionListOptions,
): Promise<void> {
  if (options.places) {
    const places = derivedPlaces(workspaceRoot, manifest);
    console.log(options.json ? JSON.stringify(places, null, 2) : formatDerivedPlaces(places));
    return;
  }
  const entries = withCentralVersions(
    packageVersionEntries(loadPackages(workspaceRoot, manifest)),
    loadVersions(workspaceRoot),
  );
  const checked: readonly NpmjsCheckedEntry[] = options.checkNpmjs ? await checkNpmjs(entries) : entries;
  if (options.json) {
    console.log(JSON.stringify(checked, null, 2));
    return;
  }
  console.log(releaseLineHeader(workspaceRoot, manifest));
  console.log(options.checkNpmjs ? formatCheckedPackageVersions(checked) : formatPackageVersions(checked));
}
