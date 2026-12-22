import { normalizeManifestKey } from '../base/manifest-key.ts';
import { type GitRunner, type Release, releaseRecords, runGit, tagsNotFetched } from '../base/releases.ts';
import { VERSIONS_FILE, loadVersions } from '../base/versions.ts';

export type VersionReleasesResult =
  | { readonly kind: 'releases'; readonly key: string; readonly releases: readonly Release[] }
  /** The tags cannot be read, so the releases are not known (exit 2). */
  | { readonly kind: 'not-known'; readonly key: string; readonly reason: string };

/**
 * `version releases <key>`: each release of a package with a central version (VERSD-04), lowest first: its version,
 * its tag, its release commit, and whether `HEAD` reaches it.
 */
export function versionReleases(workspaceRoot: string, key: string, git: GitRunner = runGit): VersionReleasesResult {
  const normalizedKey = normalizeManifestKey(key);
  if (loadVersions(workspaceRoot).packages[normalizedKey] === undefined) {
    throw new Error(`version releases: '${normalizedKey}' has no central version in ${VERSIONS_FILE}`);
  }
  const reason = tagsNotFetched(workspaceRoot, git);
  if (reason !== undefined) return { kind: 'not-known', key: normalizedKey, reason };
  return { kind: 'releases', key: normalizedKey, releases: releaseRecords(workspaceRoot, normalizedKey, git) };
}

export function formatVersionReleases(result: VersionReleasesResult): string {
  if (result.kind === 'not-known') return `the releases of '${result.key}' are not known: ${result.reason}`;
  if (result.releases.length === 0) return `'${result.key}' has no release`;
  return result.releases
    .map(
      (release) =>
        `${release.version}  ${release.tag}  ${release.commit}  ` +
        (release.reachable ? 'reached by HEAD' : 'not reached by HEAD'),
    )
    .join('\n');
}

/** Exit 0 when the releases are known, 2 when the tags cannot be read. */
export function versionReleasesCommand(workspaceRoot: string, key: string, json: boolean): 0 | 2 {
  const result = versionReleases(workspaceRoot, key);
  if (json && result.kind === 'releases') console.log(JSON.stringify(result.releases, null, 2));
  else if (result.kind === 'not-known') console.error(formatVersionReleases(result));
  else console.log(formatVersionReleases(result));
  return result.kind === 'releases' ? 0 : 2;
}
