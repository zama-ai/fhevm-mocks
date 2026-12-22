// The publish guard (DISTD-15): whether the manifest lets a payload go to a destination (npmjs.com, its Git repository,
// Soldeer), and from which ref. Each workflow job that publishes to npmjs.com runs it first (DISTR-06); `check
// distribution guards` proves that it does. The mirror engine runs it with `--to git` before any step.

import type { NpmManifest } from '../manifest.ts';
import { posix } from 'node:path';
import { releaseBranchOf } from './generation-names.ts';
import { normalizeManifestKey } from './manifest-key.ts';

export const PUBLISH_DESTINATIONS = ['npm', 'git', 'soldeer'] as const;
export type PublishDestination = (typeof PUBLISH_DESTINATIONS)[number];

export type CanPublishInput = {
  readonly manifest: NpmManifest;
  /** The payload's key in `packages`, as `./foundry/forge-fhevm-std/pkg`. */
  readonly key: string;
  /** The destination. */
  readonly to: PublishDestination;
  /** The ref of the run, as `refs/heads/release/0.14.x`; absent, the ref is not judged. */
  readonly ref?: string | undefined;
};

/** The VERSD-05 release branch, as `release/0.14.x`, or why there is none. */
export type ReleaseBranch = { readonly branch: string } | { readonly reason: string };

/**
 * The release branch of the VERSD-05 branch release line: the line the current generations name, never-released
 * ones left out. None without `generations`, with no released current generation, or with two lines.
 */
export function releaseBranch(manifest: NpmManifest): ReleaseBranch {
  const currents = Object.values(manifest.generations ?? {}).map(({ current }) => current);
  if (currents.length === 0) return { reason: 'the manifest has no generations' };
  const branches = [
    ...new Set(
      currents.map((current) => releaseBranchOf(posix.basename(current))).filter((b): b is string => b !== undefined),
    ),
  ].sort();
  if (branches.length === 0) return { reason: 'every current generation will never be released' };
  if (branches.length > 1) return { reason: `the current generations name more than one line: ${branches.join(', ')}` };
  return { branch: branches[0] ?? '' };
}

/**
 * Why the payload may not go to `to` from `ref`: empty when it may. To npm, it may when its entry is DISTD-04
 * npm-published (`npm.release: here`); to git or soldeer, when its distribution names that destination (DISTD-01).
 * Given a ref, the ref must also be the VERSD-05 release branch (DISTR-06.2).
 */
export function canPublish(input: CanPublishInput): readonly string[] {
  const { manifest, ref, to } = input;
  const key = normalizeManifestKey(input.key);
  const entry = manifest.packages[key];
  if (entry === undefined) return [`'${key}' is not an entry of npm-manifest.json`];

  const refusals: string[] = [];
  const npm = entry.distribution?.npm;
  if (to !== 'npm') {
    if (entry.distribution === undefined) {
      refusals.push(`${key} has no ${to} destination: it has no distribution (DISTD-01)`);
    } else if (entry.distribution[to] === undefined) {
      refusals.push(`${key} has no ${to} destination: its distribution does not name ${to} (DISTD-01)`);
    }
  } else if (entry.distribution === undefined) {
    refusals.push(`${key} has no npm destination: it has no distribution (DISTD-04)`);
  } else if (npm === undefined) {
    refusals.push(`${key} has no npm destination: its distribution does not name npm (DISTD-04)`);
  } else if (npm.release !== 'here') {
    refusals.push(`${key} has npm.release ${npm.release}: this branch does not publish it to npmjs.com (DISTD-04)`);
  }

  if (ref !== undefined) {
    const release = releaseBranch(manifest);
    if ('reason' in release) {
      refusals.push(`there is no VERSD-05 release branch (${release.reason}), so every run is refused`);
    } else if (ref !== `refs/heads/${release.branch}`) {
      refusals.push(
        `the run is on ${ref}; publishing is allowed only from refs/heads/${release.branch}, the VERSD-05 release branch`,
      );
    }
  }
  return refusals;
}
