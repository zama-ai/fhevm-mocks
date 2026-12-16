import { isAbsolute, relative, resolve, sep } from 'node:path';

import type { NpmManifest, NpmManifestEntry } from '../manifest.ts';

/**
 * What an agent may do with a path: `editable`, `frozen` (it lies in a previous generation), `vendored` (it is a
 * copy that a command refreshes from its source), or `outside-manifest` (no entry of the manifest holds it).
 */
export type PathStatusValue = 'editable' | 'frozen' | 'vendored' | 'outside-manifest';

export type PathStatus = {
  /** The path from the workspace root, written `./<path>`, or `.` for the root. */
  readonly path: string;
  /** The deepest entry of the manifest that holds the path, a non-package left out. */
  readonly package?: string;
  readonly kind?: NpmManifestEntry['kind'];
  /** Where `npm install` runs for the package; undefined when nothing installs it. */
  readonly installationRoot?: string;
  /** The dev package whose `publishedRelPath` is the package, when the package is published. */
  readonly devOwner?: string;
  readonly status: PathStatusValue;
  /** Why the path is not editable, each with the rule or the command that says so; most binding first. */
  readonly reasons: readonly string[];
  /** The frozen and vendored paths strictly below the path, each with its reason: what a folder holds that is not editable. */
  readonly contains: readonly string[];
};

export type PathStatusInput = {
  readonly workspaceRoot: string;
  /** The folder of the validator, which the manifest never lists (TOPOR-01.1). */
  readonly toolRoot: string;
  readonly manifest: NpmManifest;
  /** An absolute path, or one relative to the current folder. */
  readonly path: string;
};

type VendoredElement = NonNullable<NpmManifestEntry['vendored']>[number];

/** Tells where a path sits in the topology and whether an agent may edit it in place. */
export function pathStatus(input: PathStatusInput): PathStatus {
  const absolute = resolve(input.path);
  const path = keyOf(input.workspaceRoot, absolute);
  if (path === undefined) throw new Error(`${absolute} is outside the workspace root ${input.workspaceRoot}`);

  const outside = outsideManifestReason(input, absolute, path);
  if (outside !== undefined) return { path, status: 'outside-manifest', reasons: [outside], contains: [] };

  const packageKey = holdingPackage(input.manifest, path);
  const entry = input.manifest.packages[packageKey];
  const reasons = [...frozenReasons(input.manifest, path), ...vendoredReasons(input.manifest, path)];

  return {
    path,
    package: packageKey,
    kind: entry?.kind,
    installationRoot: installationRoot(packageKey, entry),
    devOwner: entry?.kind === 'published' ? devOwnerOf(input.manifest, packageKey) : undefined,
    status: statusOf(input.manifest, path, reasons),
    reasons,
    contains: readOnlyBelow(input.manifest, path),
  };
}

/** Every frozen or vendored path strictly below `path`, with its reason, sorted by path. */
function readOnlyBelow(manifest: NpmManifest, path: string): readonly string[] {
  const below = (candidate: string): boolean => candidate !== path && isUnder(path, candidate);
  const zones = [
    ...Object.entries(manifest.generations ?? {}).flatMap(([family, { previous }]) =>
      previous !== undefined && below(previous) ? [{ at: previous, reason: frozenReason(previous, family) }] : [],
    ),
    ...Object.entries(manifest.packages).flatMap(([key, entry]) =>
      (entry.vendored ?? []).flatMap((element) => {
        const destination = join(key, element.relPath);
        const copies = element.files === undefined ? [''] : element.files;
        return copies
          .map((file) => ({ at: file === '' ? destination : `${destination}/${file}`, file }))
          .filter(({ at }) => below(at))
          .map(({ at, file }) => ({ at, reason: vendoredReason(element, destination, file) }));
      }),
    ),
  ];
  return zones.sort((left, right) => left.at.localeCompare(right.at)).map(({ reason }) => reason);
}

function frozenReason(previous: string, family: string): string {
  return `${previous} is the previous generation of ${family}: change it only on its release branch (R-04, NR-27)`;
}

function statusOf(manifest: NpmManifest, path: string, reasons: readonly string[]): PathStatusValue {
  if (reasons.length === 0) return 'editable';
  return frozenReasons(manifest, path).length > 0 ? 'frozen' : 'vendored';
}

/** `./a/b` for a path inside the root, `.` for the root itself, undefined outside it. */
function keyOf(root: string, absolute: string): string | undefined {
  const fromRoot = relative(resolve(root), absolute);
  if (fromRoot === '') return '.';
  if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) return undefined;
  return `./${fromRoot.split(sep).join('/')}`;
}

/** True when `path` is `key` or lies below it; every path lies below `.`. */
function isUnder(key: string, path: string): boolean {
  return key === '.' || path === key || path.startsWith(`${key}/`);
}

function outsideManifestReason(input: PathStatusInput, absolute: string, path: string): string | undefined {
  const toolKey = keyOf(input.workspaceRoot, input.toolRoot);
  if (toolKey !== undefined && keyOf(input.toolRoot, absolute) !== undefined) {
    return `the validator ${toolKey} has no manifest entry (TOPOR-01.1)`;
  }
  const excluded = (input.manifest.inventory?.exclude ?? []).find((key) => isUnder(key, path));
  if (excluded !== undefined) return `${excluded} is in inventory.exclude, so no manifest entry holds it (TOPOR-01.1)`;
  return undefined;
}

function holdingPackage(manifest: NpmManifest, path: string): string {
  return Object.entries(manifest.packages)
    .filter(([key, entry]) => entry.kind !== 'non-package' && isUnder(key, path))
    .map(([key]) => key)
    .reduce((deepest, key) => (key.length > deepest.length ? key : deepest), '.');
}

function installationRoot(key: string, entry: NpmManifestEntry | undefined): string | undefined {
  if (entry === undefined) return undefined;
  if (entry.kind === 'workspace-root' || entry.kind === 'standalone') return key;
  if (entry.member === true) return entry.memberOf ?? '.';
  return undefined;
}

function devOwnerOf(manifest: NpmManifest, publishedKey: string): string | undefined {
  return Object.entries(manifest.packages).find(
    ([, entry]) => entry.kind === 'dev' && entry.publishedRelPath === publishedKey,
  )?.[0];
}

function frozenReasons(manifest: NpmManifest, path: string): readonly string[] {
  return Object.entries(manifest.generations ?? {}).flatMap(([family, { previous }]) =>
    previous !== undefined && isUnder(previous, path) ? [frozenReason(previous, family)] : [],
  );
}

function vendoredReasons(manifest: NpmManifest, path: string): readonly string[] {
  const reasons: string[] = [];
  for (const [key, entry] of Object.entries(manifest.packages)) {
    for (const element of entry.vendored ?? []) {
      const destination = join(key, element.relPath);
      const file = vendoredFile(element, destination, path);
      if (file === undefined) continue;
      reasons.push(vendoredReason(element, destination, file));
    }
  }
  return reasons;
}

/**
 * The name of the copied file, `''` for a path under a whole vendored folder, or undefined when the path is no
 * copy: a vendored element with `files` copies only those files of its folder.
 */
function vendoredFile(element: VendoredElement, destination: string, path: string): string | undefined {
  if (element.files === undefined) return isUnder(destination, path) ? '' : undefined;
  return element.files.find((file) => path === `${destination}/${file}`);
}

function vendoredReason(element: VendoredElement, destination: string, file: string): string {
  if (typeof element.source === 'string') {
    const sourceName = file === '' ? '' : `/${element.renamed?.[file] ?? file}`;
    return `${destination}${file === '' ? '' : `/${file}`} is a copy of ${element.source}${sourceName}: edit the source, then run sync vendored`;
  }
  const { repository, tag, from } = element.source;
  return `${destination} is vendored from ${repository} ${tag} ${from}: move it with bump vendored, never by hand (NR-42a)`;
}

/** Joins a package key and a `./` path relative to it into a key. */
function join(key: string, relPath: string): string {
  const tail = relPath.replace(/^\.\//, '');
  return key === '.' ? `./${tail}` : `${key}/${tail}`;
}
