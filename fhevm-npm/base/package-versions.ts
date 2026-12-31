// The version every distributed payload carries, with how it is distributed: to npm, to a mirror
// repository, or both. Read off the manifest's `published` entries and their package.json files.

import type { NpmManifestEntry } from '../manifest.ts';
import type { LoadedPackage } from './npm.ts';
import type { VersionsFile } from './versions.ts';

export type DistributionChannel = 'npm' | 'mirror';

export type PackageVersionEntry = {
  readonly key: string;
  readonly name: string;
  /** What package.json says — derived state. */
  readonly version: string;
  /** What sdk/versions.json says — the authority; absent when the caller did not load it. */
  readonly central?: string;
  readonly channels: readonly DistributionChannel[];
  /** The local payload's package.json `repository` URL, as written. */
  readonly repository?: string;
  readonly mirrorRepository?: string;
};

/**
 * The channels a payload is published on.
 */
export function distributionChannels(entry: NpmManifestEntry): readonly DistributionChannel[] {
  // A payload with no `distribution` field is npm-published; a `mirror` block adds the mirror channel.
  if (entry.distribution !== undefined) return entry.distribution;
  return entry.mirror === undefined ? ['npm'] : ['npm', 'mirror'];
}

export function packageVersionEntries(packages: readonly LoadedPackage[]): readonly PackageVersionEntry[] {
  return packages
    .flatMap((pkg: LoadedPackage): PackageVersionEntry[] => {
      const entry = pkg.inventory;
      if (entry.kind !== 'published') return [];
      const mirrorRepository = entry.mirror?.repository;
      const repository = _repositoryUrl(pkg.packageJson.repository);
      return [
        {
          key: pkg.key,
          ...(repository === undefined ? {} : { repository }),
          name: pkg.packageJson.name ?? entry.name ?? pkg.key,
          version: pkg.packageJson.version ?? '(no version)',
          channels: distributionChannels(entry),
          ...(mirrorRepository === undefined ? {} : { mirrorRepository }),
        },
      ];
    })
    .sort((left: PackageVersionEntry, right: PackageVersionEntry) => left.key.localeCompare(right.key));
}

/**
 * The same entries with the central version beside the derived one; a payload the file lacks shows '-'.
 */
export function withCentralVersions(
  entries: readonly PackageVersionEntry[],
  versions: VersionsFile,
): readonly PackageVersionEntry[] {
  return entries.map((entry: PackageVersionEntry) => ({
    ...entry,
    central: versions.packages[entry.key] ?? '-',
  }));
}

export function formatPackageVersions(entries: readonly PackageVersionEntry[]): string {
  const central = _hasCentral(entries);
  const rows = entries.map((entry: PackageVersionEntry) => [
    entry.key,
    entry.name,
    ..._centralCell(entry, central),
    entry.version,
    entry.channels.join('+'),
    entry.mirrorRepository ?? '',
  ]);
  return _formatTable(['package', 'name', ..._centralHeader(central), 'version', 'distribution', 'mirror'], rows);
}

/**
 * The central column appears only when the caller loaded sdk/versions.json, so older callers keep their table.
 */
function _hasCentral(entries: readonly PackageVersionEntry[]): boolean {
  return entries.some((entry: PackageVersionEntry) => entry.central !== undefined);
}

function _centralHeader(central: boolean): readonly string[] {
  return central ? ['central'] : [];
}

function _centralCell(entry: PackageVersionEntry, central: boolean): readonly string[] {
  return central ? [entry.central ?? '-'] : [];
}

function _formatTable(header: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const widths = header.map((title: string, i: number) =>
    Math.max(title.length, ...rows.map((row: readonly string[]) => row[i]?.length ?? 0)),
  );
  const line = (row: readonly string[]): string =>
    row
      .map((cell: string, i: number) => cell.padEnd(widths[i] ?? cell.length))
      .join('  ')
      .trimEnd();
  return [line(header), ...rows.map(line)].join('\n');
}

////////////////////////////////////////////////////////////////////////////////
// --check-npmjs: is the listed version on the public registry?
////////////////////////////////////////////////////////////////////////////////

/** What npm recorded about one publication: the commit it was published from and the repository it declared. */
export type NpmjsPublication = {
  /** `gitHead`, present when `npm publish` ran from a git checkout. */
  readonly gitHead?: string;
  /** The published package.json's repository URL, normalized (no `git+`, no `.git`). */
  readonly repository?: string;
  readonly publishedAt?: string;
};

export type NpmjsStatus =
  /** The listed version is on npmjs; `latest` is the registry's dist-tag. */
  | ({
      readonly kind: 'published';
      readonly latest: string;
    } & NpmjsPublication)
  /** The package exists on npmjs but not at this version — what an upcoming release looks like. */
  | {
      readonly kind: 'unpublished';
      readonly latest: string;
    }
  /** npmjs has never seen this package name. */
  | { readonly kind: 'unknown-package' }
  | {
      readonly kind: 'error';
      readonly detail: string;
    };

export type NpmjsCheckedEntry = PackageVersionEntry & {
  readonly npmjs?: NpmjsStatus;
  /** The registry's repository differs from the local payload's `repository` field. */
  readonly repositoryMismatch?: boolean;
};

/** What the check needs from the registry: the status code and the JSON body of `GET /<name>`. */
export type RegistryFetch = (url: string) => Promise<{
  readonly status: number;
  readonly json: () => Promise<unknown>;
}>;

const NPMJS_REGISTRY = 'https://registry.npmjs.org';

export function npmjsPackageUrl(name: string): string {
  return `${NPMJS_REGISTRY}/${encodeURIComponent(name)}`;
}

function _field(holder: unknown, key: string): unknown {
  return typeof holder === 'object' && holder !== null && key in holder
    ? (holder as Record<string, unknown>)[key]
    : undefined;
}

/**
 * `git+https://github.com/x/y.git` and `https://github.com/x/y` are the same repository.
 */
export function normalizeRepositoryUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  return url
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/\.git$/, '')
    .replace(/\/$/, '');
}

function _registryVersions(
  body: unknown,
  version: string,
):
  | {
      readonly versions: readonly string[];
      readonly latest: string;
      readonly publication: NpmjsPublication;
    }
  | undefined {
  const versions = _field(body, 'versions');
  if (typeof versions !== 'object' || versions === null) return undefined;
  const latest = _field(_field(body, 'dist-tags'), 'latest');
  const meta = _field(versions, version);
  const gitHead = _field(meta, 'gitHead');
  const repositoryField = _field(meta, 'repository');
  const repository = typeof repositoryField === 'string' ? repositoryField : _field(repositoryField, 'url');
  const publishedAt = _field(_field(body, 'time'), version);
  return {
    versions: Object.keys(versions),
    latest: typeof latest === 'string' ? latest : '?',
    publication: {
      ...(typeof gitHead === 'string' ? { gitHead } : {}),
      ...(typeof repository === 'string' ? { repository: normalizeRepositoryUrl(repository) } : {}),
      ...(typeof publishedAt === 'string' ? { publishedAt } : {}),
    },
  };
}

export async function npmjsStatus(name: string, version: string, fetchRegistry: RegistryFetch): Promise<NpmjsStatus> {
  try {
    const response = await fetchRegistry(npmjsPackageUrl(name));
    if (response.status === 404) return { kind: 'unknown-package' };
    if (response.status !== 200)
      return {
        kind: 'error',
        detail: `HTTP ${String(response.status)}`,
      };
    const registry = _registryVersions(await response.json(), version);
    if (registry === undefined)
      return {
        kind: 'error',
        detail: 'unexpected registry payload',
      };
    return registry.versions.includes(version)
      ? {
          kind: 'published',
          latest: registry.latest,
          ...registry.publication,
        }
      : {
          kind: 'unpublished',
          latest: registry.latest,
        };
  } catch (error) {
    return {
      kind: 'error',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Checks every npm-distributed entry against npmjs; mirror-only payloads are left as they are.
 */
export async function checkNpmjs(
  entries: readonly PackageVersionEntry[],
  fetchRegistry: RegistryFetch = (url: string) => fetch(url, { signal: AbortSignal.timeout(15_000) }),
): Promise<readonly NpmjsCheckedEntry[]> {
  return Promise.all(
    entries.map(async (entry: PackageVersionEntry): Promise<NpmjsCheckedEntry> => {
      if (!entry.channels.includes('npm')) return entry;
      const npmjs = await npmjsStatus(entry.name, entry.version, fetchRegistry);
      const registryRepository = npmjs.kind === 'published' ? npmjs.repository : undefined;
      const mismatch =
        registryRepository !== undefined &&
        entry.repository !== undefined &&
        registryRepository !== normalizeRepositoryUrl(entry.repository);
      return {
        ...entry,
        npmjs,
        ...(mismatch ? { repositoryMismatch: true } : {}),
      };
    }),
  );
}

export function formatNpmjsStatus(status: NpmjsStatus | undefined): string {
  if (status === undefined) return '-';
  switch (status.kind) {
    case 'published':
      return `published (latest ${status.latest})`;
    case 'unpublished':
      return `NOT published (latest ${status.latest})`;
    case 'unknown-package':
      return 'NOT on npmjs (unknown package)';
    case 'error':
      return `error: ${status.detail}`;
  }
}

export function formatCheckedPackageVersions(entries: readonly NpmjsCheckedEntry[]): string {
  const central = _hasCentral(entries);
  const rows = entries.map((entry: NpmjsCheckedEntry) => {
    const publication = entry.npmjs?.kind === 'published' ? entry.npmjs : undefined;
    return [
      entry.key,
      entry.name,
      ..._centralCell(entry, central),
      entry.version,
      entry.channels.join('+'),
      formatNpmjsStatus(entry.npmjs),
      publication?.publishedAt?.slice(0, 10) ?? '',
      `${publication?.repository ?? ''}${entry.repositoryMismatch === true ? ' (!= local)' : ''}`,
      publication?.gitHead ?? '',
      entry.mirrorRepository ?? '',
    ];
  });
  return _formatTable(
    [
      'package',
      'name',
      ..._centralHeader(central),
      'version',
      'distribution',
      'npmjs',
      'published',
      'npmjs repository',
      'gitHead',
      'mirror',
    ],
    rows,
  );
}

/**
 * package.json allows `repository` as a string or as `{ type, url }`.
 */
function _repositoryUrl(repository: unknown): string | undefined {
  if (typeof repository === 'string') return repository;
  const url = _field(repository, 'url');
  return typeof url === 'string' ? url : undefined;
}
