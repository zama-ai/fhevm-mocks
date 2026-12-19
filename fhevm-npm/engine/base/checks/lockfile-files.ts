// The lockfiles of the Lockfiles book (rules/lockfiles/): the LOCKD-01 committed lockfiles, their holders, and the
// LOCKD-03 downloaded nodes of one lockfile. `list-lockfiles` prints them; the checks of LOCKR-01 to LOCKR-05 read them.

import { spawnSync } from 'node:child_process';
import { posix } from 'node:path';

import { type NpmManifest, registeredConsumers } from '../../manifest.ts';

/** One LOCKD-01 committed lockfile and its holder. */
export type LockfileRow = {
  /** The lockfile, relative to the workspace root, as `./hardhat/v3/package-lock.json`. */
  readonly path: string;
  /** The holder folder, as a manifest key: `.`, `./hardhat/v3`. */
  readonly holder: string;
  /** The kind of the manifest entry whose key is the holder; undefined when no entry has that key. */
  readonly kind: string | undefined;
  /** A LOCKD-02 consumer lockfile: its holder is a registered consumer that is no member. */
  readonly consumer: boolean;
};

/** One LOCKD-03 downloaded node of a lockfile. */
export type DownloadedNode = {
  readonly key: string;
  readonly name: string;
  readonly version: string | undefined;
  readonly resolved: string;
};

/**
 * The LOCKD-01 committed lockfiles: each `package-lock.json` under the root that git tracks or would track, relative
 * to the root and sorted. Undefined when git cannot list them, outside a git repository for one.
 */
export function committedLockfiles(workspaceRoot: string): readonly string[] | undefined {
  const result = spawnSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ':(glob)**/package-lock.json'],
    { cwd: workspaceRoot, encoding: 'utf8' },
  );
  if (result.status !== 0) return undefined;
  return [...new Set(result.stdout.split('\0').filter(Boolean))].sort();
}

/** The manifest key of a folder relative to the root: `.` for the root, `./<folder>` for the others. */
function keyOf(folder: string): string {
  return folder === '.' || folder === '' ? '.' : `./${folder}`;
}

/** Each LOCKD-01 committed lockfile with its holder; undefined when git cannot list them. */
export function lockfileRows(workspaceRoot: string, manifest: NpmManifest): readonly LockfileRow[] | undefined {
  const files = committedLockfiles(workspaceRoot);
  if (files === undefined) return undefined;
  const consumers = new Set(
    Object.values(manifest.packages).flatMap((entry) =>
      registeredConsumers(entry).map((registration) => registration.consumerKey),
    ),
  );
  return files.map((file) => {
    const holder = keyOf(posix.dirname(file));
    const entry = manifest.packages[holder];
    return {
      path: `./${file}`,
      holder,
      kind: entry?.kind,
      consumer: entry !== undefined && consumers.has(holder) && entry.member !== true,
    };
  });
}

/** The parsed `packages` map of a lockfile's text; undefined when the text is no JSON or has no `packages` object. */
export function lockfilePackages(
  text: string,
): Readonly<Record<string, Readonly<Record<string, unknown>>>> | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
  const packages = (parsed as { packages?: unknown } | null)?.packages;
  if (typeof packages !== 'object' || packages === null || Array.isArray(packages)) return undefined;
  return packages as Record<string, Readonly<Record<string, unknown>>>;
}

/** The package of a node (LOCKD-03): its `name` field when it has one, else the part of its key after the last `node_modules/`. */
export function packageOfNode(key: string, node: Readonly<Record<string, unknown>>): string {
  if (typeof node['name'] === 'string') return node['name'];
  const at = key.lastIndexOf('node_modules/');
  return at === -1 ? key : key.slice(at + 'node_modules/'.length);
}

/** The LOCKD-03 downloaded nodes of a `packages` map: each node whose `resolved` is an http(s) URL. */
export function downloadedNodes(
  packages: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): readonly DownloadedNode[] {
  return Object.entries(packages).flatMap(([key, node]) => {
    const resolved = node['resolved'];
    if (key === '' || node['link'] === true || typeof resolved !== 'string' || !/^https?:\/\//i.test(resolved))
      return [];
    const version = typeof node['version'] === 'string' ? node['version'] : undefined;
    return [{ key, name: packageOfNode(key, node), version, resolved }];
  });
}
