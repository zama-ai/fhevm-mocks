import type { Violation } from '../diagnostics.ts';
import { isPlainObject } from '../test-engine/json.ts';

/** The one registry a committed lockfile may resolve a package from. */
export const NPM_REGISTRY = 'https://registry.npmjs.org/';

/** How many offending entries one violation names before it gives only the count. */
const LISTED_ENTRIES = 5;

/** A committed lockfile: where it is, for the report, and its parsed content. */
export type LockfileContent = {
  readonly key: string;
  readonly lockfile: unknown;
};

/**
 * One violation for each lockfile that resolves a package over http(s) from a host other than the npm registry, such
 * as the `zama.firewall.socket.dev` proxy that a local `.npmrc` can set. npm rewrites only `registry.npmjs.org`
 * URLs to the registry that an install is configured with, so any other host is fetched as written: a CI runner, or
 * a contributor, that cannot reach it fails to install.
 *
 * A `resolved` that is not an http(s) URL passes: a local path or `file:` (a workspace member or a linked package,
 * nothing to download), and a `git+` URL, which the package.json declares on purpose.
 */
export function validateLockfileRegistry(lockfiles: readonly LockfileContent[]): readonly Violation[] {
  return lockfiles.flatMap((lockfile: LockfileContent) => {
    const offending = _offendingEntries(lockfile.lockfile);

    if (offending.length === 0) return [];

    const listed = offending.slice(0, LISTED_ENTRIES).join('; ');
    const more = offending.length > LISTED_ENTRIES ? `; and ${String(offending.length - LISTED_ENTRIES)} more` : '';

    return [
      {
        rule: 'NR-113',
        packageKey: lockfile.key,
        message:
          `${String(offending.length)} package(s) resolved outside ${NPM_REGISTRY}: ${listed}${more}. ` +
          `Replace the host with ${NPM_REGISTRY} (the tarball and its integrity are the same)`,
      },
    ];
  });
}

/**
 * The entries of a lockfile whose `resolved` is an http(s) URL outside the npm registry, as `<path> <url>`.
 */
function _offendingEntries(lockfile: unknown): readonly string[] {
  const packages = isPlainObject(lockfile) ? lockfile.packages : undefined;

  if (!isPlainObject(packages)) return [];

  const offending: string[] = [];

  for (const [path, entry] of Object.entries(packages)) {
    const resolved = isPlainObject(entry) ? entry.resolved : undefined;

    if (typeof resolved !== 'string' || !/^https?:\/\//i.test(resolved)) continue;

    if (!resolved.startsWith(NPM_REGISTRY)) offending.push(`${path === '' ? '.' : path} ${resolved}`);
  }

  return offending;
}
