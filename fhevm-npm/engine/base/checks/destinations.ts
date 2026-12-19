// The network checks of the destinations (DISTR-08 to DISTR-11): `check distribution exists | npm | soldeer | git`.
// Each reads a destination and compares it with its source, this repository at each release's tag, never with another
// copy. Read-only everywhere. A read that fails, or a part the check cannot render, is not decided, never passed.

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type DestinationReaders,
  type FileSet,
  type NpmRender,
  NETWORK_READERS,
  npmRender,
  repositoryPath,
  sha512Integrity,
  trackedFiles,
  treeOf,
  unpackTarball,
  unpackZip,
} from '../destinations.ts';
import { releaseBranch } from '../distribution-guard.ts';
import { inspectPublishVerification } from './distribution-guards.ts';
import { releaseRecords, runGit } from '../releases.ts';
import { type ParsedVersion, compareVersions, parseVersion } from '../semver.ts';

export type DestinationKind = 'exists' | 'npm' | 'soldeer' | 'git';

export type DestinationInspection = {
  readonly violations: readonly Violation[];
  readonly undecided: readonly string[];
  /** One line per thing checked and found right, for the output. */
  readonly checked: readonly string[];
};

/** A release of an entry (VERSD-04): its version and its tag. */
export type ReleaseRef = { readonly version: string; readonly tag: string };

/** The sources a check compares with: this repository's releases and their renders, injected for the tests. */
export type DestinationSources = {
  readonly releases: (key: string) => readonly ReleaseRef[];
  readonly npmRender: (key: string, tag: string, askIgnored: readonly string[]) => NpmRender;
  readonly tracked: (key: string, tag: string) => FileSet;
  /** The tree object of the key at the tag. */
  readonly tree: (key: string, tag: string) => string;
  /** The `name` of the key's package.json at the tag, or at HEAD without a tag. */
  readonly packageName: (key: string, tag?: string) => string;
};

export function repositorySources(workspaceRoot: string): DestinationSources {
  return {
    releases: (key) => releaseRecords(workspaceRoot, key).map(({ version, tag }) => ({ version, tag })),
    npmRender: (key, tag, askIgnored) => npmRender(workspaceRoot, key, tag, askIgnored),
    tracked: (key, tag) => trackedFiles(workspaceRoot, key, tag),
    tree: (key, tag) => treeOf(workspaceRoot, key, tag),
    packageName: (key, tag) => {
      const text =
        tag === undefined
          ? readFileSync(join(workspaceRoot, key, 'package.json'), 'utf8')
          : runGit(['show', `${tag}:${repositoryPath(workspaceRoot, key)}/package.json`], workspaceRoot);
      return (JSON.parse(text) as { name?: string }).name ?? '';
    },
  };
}

export type DestinationOptions = {
  /** The entries to judge; every entry with the destination when absent. */
  readonly keys?: readonly string[];
  /** One release `X.Y.Z` instead of every release from `since`. */
  readonly release?: string;
  /**
   * npm only, with one key and `release`: the tarball the release's build packed, taken as its render (DISTD-06), so
   * that the release workflow decides DISTR-09.2 for a built payload. The version need not be tagged yet.
   */
  readonly render?: string;
  /** npm only: also judge DISTR-09.3 on the workflows (default true); the offline tests of the network part skip it. */
  readonly workflows?: boolean;
  readonly readers?: DestinationReaders;
  readonly sources?: DestinationSources;
};

type Distribution = NonNullable<NpmManifest['packages'][string]['distribution']>;

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

class Report {
  readonly violations: Violation[] = [];
  readonly undecided: string[] = [];
  readonly checked: string[] = [];
  add(subRule: `DISTR-${string}.${string}`, key: string, message: string): void {
    const rule = subRule.replace(/\.\d+$/, '') as `DISTR-${string}`;
    this.violations.push({ rule, subRule, packageKey: key, message: `${subRule}: ${message}` });
  }
  result(): DestinationInspection {
    return { violations: this.violations, undecided: this.undecided, checked: this.checked };
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeKey(key: string): string {
  return key.startsWith('./') ? key : `./${key.replace(/^\/+/, '')}`;
}

/** The entries to judge: the given keys (each must declare the destination), or every entry that declares it. */
function entriesWith(
  manifest: NpmManifest,
  report: Report,
  keys: readonly string[] | undefined,
  has: (distribution: Distribution) => boolean,
  what: string,
): readonly [string, Distribution][] {
  const all = Object.entries(manifest.packages)
    .filter(([, entry]) => entry.distribution !== undefined && has(entry.distribution))
    .map(([key, entry]) => [key, entry.distribution as Distribution] as [string, Distribution])
    .sort(([a], [b]) => a.localeCompare(b));
  if (keys === undefined) return all;
  return keys.map(normalizeKey).flatMap((key): [string, Distribution][] => {
    const found = all.find(([candidate]) => candidate === key);
    if (found === undefined) report.undecided.push(`${key} declares no ${what} destination`);
    return found === undefined ? [] : [found];
  });
}

/**
 * The releases a destination must hold (DISTD-08): every release of this branch's VERSD-05 line from `since`, in
 * SemVer order; with `--release`, that one, which must be among them.
 */
function releasesFrom(
  manifest: NpmManifest,
  report: Report,
  sources: DestinationSources,
  key: string,
  since: string | null | undefined,
  release: string | undefined,
): readonly ReleaseRef[] | undefined {
  if (since === null || since === undefined) {
    if (release !== undefined) report.undecided.push(`${key}: its since is null, so it holds no release yet`);
    return [];
  }
  const branch = releaseBranch(manifest);
  if (!('branch' in branch)) {
    report.undecided.push(`${key}: no release line for this branch: ${branch.reason}`);
    return undefined;
  }
  const line = /^release\/(\d+\.\d+)\.x$/.exec(branch.branch)?.[1];
  const floor = parseVersion(since);
  let releases: readonly ReleaseRef[];
  try {
    releases = sources.releases(key);
  } catch (error) {
    report.undecided.push(`${key}: the release tags cannot be read: ${message(error)}`);
    return undefined;
  }
  const inScope = releases.filter((candidate) => {
    const version = parseVersion(candidate.version);
    return (
      version !== undefined &&
      floor !== undefined &&
      compareVersions(version, floor) >= 0 &&
      `${String(version.major)}.${String(version.minor)}` === line
    );
  });
  if (release === undefined) return inScope;
  const one = inScope.filter((candidate) => candidate.version === release);
  if (one.length === 0) {
    report.undecided.push(`${key}: ${release} is not a release of the line ${line ?? '?'} from ${since}`);
  }
  return one;
}

/**
 * With `--render`: the one version given, which must lie on this branch's line from `since`, tagged or not (the
 * release workflow checks a version right after its publish, before its tag may exist).
 */
function versionFrom(
  manifest: NpmManifest,
  report: Report,
  key: string,
  since: string | null | undefined,
  release: string | undefined,
): readonly ReleaseRef[] | undefined {
  const branch = releaseBranch(manifest);
  const line = 'branch' in branch ? /^release\/(\d+\.\d+)\.x$/.exec(branch.branch)?.[1] : undefined;
  const version = release === undefined ? undefined : parseVersion(release);
  const floor = since === null || since === undefined ? undefined : parseVersion(since);
  if (
    release === undefined ||
    version === undefined ||
    version.prerelease.length > 0 ||
    floor === undefined ||
    compareVersions(version, floor) < 0 ||
    `${String(version.major)}.${String(version.minor)}` !== line
  ) {
    report.undecided.push(
      `${key}: --render needs --release X.Y.Z on the line ${line ?? '?'} from ${since ?? 'no since'}`,
    );
    return undefined;
  }
  return [{ version: release, tag: `v${release}` }];
}

/** Path by path, then byte by byte; `undecidable` paths on the copy only are not decided, not findings. */
function compareCopy(
  report: Report,
  subRule: `DISTR-${string}.${string}`,
  key: string,
  where: string,
  render: FileSet,
  copy: FileSet,
  undecidable: ReadonlySet<string> = new Set(),
): void {
  const before = report.violations.length;
  const notRendered: string[] = [];
  for (const path of [...new Set([...render.keys(), ...copy.keys()])].sort()) {
    const expected = render.get(path);
    const served = copy.get(path);
    if (served === undefined) report.add(subRule, key, `${where} lacks ${path}, which its render holds`);
    else if (expected === undefined) {
      if (undecidable.has(path)) notRendered.push(path);
      else report.add(subRule, key, `${where} holds ${path}, which its render does not`);
    } else if (!expected.equals(served)) report.add(subRule, key, `${where}: ${path} differs from its render`);
  }
  if (notRendered.length > 0) {
    report.undecided.push(
      `${key}: ${where} holds ${String(notRendered.length)} file(s) of build output (ignored at the tag, such as ${notRendered[0] ?? ''}), which a render of the bare commit cannot produce`,
    );
  }
  if (report.violations.length === before && notRendered.length === 0) {
    report.checked.push(`${key}: ${where} equals its render`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-08: every destination exists.
// ---------------------------------------------------------------------------------------------------------------------

export async function inspectExists(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: DestinationOptions = {},
): Promise<DestinationInspection> {
  const report = new Report();
  const readers = options.readers ?? NETWORK_READERS;
  const sources = options.sources ?? repositorySources(workspaceRoot);
  for (const [key, distribution] of entriesWith(manifest, report, options.keys, () => true, 'distribution')) {
    if (distribution.git !== undefined) {
      const repository = distribution.git.repository;
      try {
        const refs = await readers.gitRefs(repository);
        if (refs.kind === 'absent') report.add('DISTR-08.1', key, refs.why);
        else report.checked.push(`${key}: ${repository} can be read without credentials`);
      } catch (error) {
        report.undecided.push(`${key}: ${message(error)}`);
      }
    }
    if (distribution.npm !== undefined) {
      try {
        const name = sources.packageName(key);
        const versions = await readers.npmVersions(name);
        if (versions.kind === 'absent') report.add('DISTR-08.2', key, versions.why);
        else if (versions.value.size === 0) report.add('DISTR-08.2', key, `npmjs.com serves no version of ${name}`);
        else report.checked.push(`${key}: npmjs.com serves ${name}`);
      } catch (error) {
        report.undecided.push(`${key}: ${message(error)}`);
      }
    }
    if (distribution.soldeer !== undefined) {
      const project = distribution.soldeer.name;
      try {
        const revisions = await readers.soldeerRevisions(project);
        if (revisions.kind === 'absent') report.add('DISTR-08.3', key, revisions.why);
        else report.checked.push(`${key}: soldeer.xyz knows ${project}`);
      } catch (error) {
        report.undecided.push(`${key}: ${message(error)}`);
      }
    }
  }
  return report.result();
}

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-09: npm holds every release from npm.since, each equal to its render.
// ---------------------------------------------------------------------------------------------------------------------

export async function inspectNpm(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: DestinationOptions = {},
): Promise<DestinationInspection> {
  const report = new Report();
  const readers = options.readers ?? NETWORK_READERS;
  const sources = options.sources ?? repositorySources(workspaceRoot);
  if (options.workflows !== false) {
    const verification = inspectPublishVerification(workspaceRoot);
    report.violations.push(...verification.violations);
    report.undecided.push(...verification.undecided);
  }
  const npmPublished = (distribution: Distribution): boolean => distribution.npm?.release === 'here';
  for (const [key, distribution] of entriesWith(manifest, report, options.keys, npmPublished, 'npm-published')) {
    const releases =
      options.render === undefined
        ? releasesFrom(manifest, report, sources, key, distribution.npm?.since, options.release)
        : versionFrom(manifest, report, key, distribution.npm?.since, options.release);
    if (releases === undefined || releases.length === 0) continue;
    let name: string;
    let versions: Awaited<ReturnType<DestinationReaders['npmVersions']>>;
    try {
      name = sources.packageName(key, options.render === undefined ? releases[0]?.tag : undefined);
      versions = await readers.npmVersions(name);
    } catch (error) {
      report.undecided.push(`${key}: ${message(error)}`);
      continue;
    }
    for (const release of releases) {
      const served = versions.kind === 'found' ? versions.value.get(release.version) : undefined;
      if (served === undefined) {
        report.add('DISTR-09.1', key, `npmjs.com does not serve ${name}@${release.version}`);
        continue;
      }
      try {
        const bytes = await readers.download(served.tarball);
        if (sha512Integrity(bytes) !== served.integrity) {
          report.add(
            'DISTR-09.2',
            key,
            `${name}@${release.version}: the tarball does not match its recorded integrity`,
          );
          continue;
        }
        const copy = unpackTarball(bytes);
        const render =
          options.render === undefined
            ? sources.npmRender(key, release.tag, [...copy.keys()])
            : { files: unpackTarball(readFileSync(options.render)), ignored: new Set<string>() };
        compareCopy(report, 'DISTR-09.2', key, `npm ${name}@${release.version}`, render.files, copy, render.ignored);
      } catch (error) {
        report.undecided.push(`${key}@${release.version}: ${message(error)}`);
      }
    }
  }
  return report.result();
}

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-10: Soldeer holds every release from soldeer.since, each equal to its render, and npm holds each of them.
// ---------------------------------------------------------------------------------------------------------------------

export async function inspectSoldeer(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: DestinationOptions = {},
): Promise<DestinationInspection> {
  const report = new Report();
  const readers = options.readers ?? NETWORK_READERS;
  const sources = options.sources ?? repositorySources(workspaceRoot);
  const withSoldeer = (distribution: Distribution): boolean => distribution.soldeer !== undefined;
  for (const [key, distribution] of entriesWith(manifest, report, options.keys, withSoldeer, 'soldeer')) {
    const project = distribution.soldeer?.name ?? '';
    const releases = releasesFrom(manifest, report, sources, key, distribution.soldeer?.since, options.release);
    if (releases === undefined) continue;
    let listed: Awaited<ReturnType<DestinationReaders['soldeerRevisions']>>;
    try {
      listed = await readers.soldeerRevisions(project);
    } catch (error) {
      report.undecided.push(`${key}: ${message(error)}`);
      continue;
    }
    if (listed.kind === 'absent') {
      report.add('DISTR-10.1', key, listed.why);
      continue;
    }
    const live = listed.value.filter((revision) => !revision.deleted);
    if (options.release === undefined) {
      for (const revision of live.filter(
        (candidate) => (parseVersion(candidate.version)?.prerelease.length ?? 0) > 0,
      )) {
        report.add('DISTR-10.1', key, `soldeer.xyz serves the prerelease ${project}~${revision.version}`);
      }
    }
    for (const release of releases) {
      const revision = live.find((candidate) => candidate.version === release.version);
      if (revision === undefined) {
        report.add('DISTR-10.1', key, `soldeer.xyz does not serve ${project}~${release.version}`);
        continue;
      }
      try {
        const copy = unpackZip(await readers.download(revision.url));
        compareCopy(
          report,
          'DISTR-10.2',
          key,
          `soldeer ${project}~${release.version}`,
          sources.tracked(key, release.tag),
          copy,
        );
      } catch (error) {
        report.undecided.push(`${key}~${release.version}: ${message(error)}`);
      }
    }
    // DISTR-10.3: npm serves each release Soldeer serves.
    const plain = live.filter(
      (revision) =>
        parseVersion(revision.version) !== undefined &&
        parseVersion(revision.version)?.prerelease.length === 0 &&
        (options.release === undefined || revision.version === options.release),
    );
    if (plain.length === 0) continue;
    try {
      const name = sources.packageName(key);
      const versions = await readers.npmVersions(name);
      for (const revision of plain) {
        if (versions.kind === 'found' && versions.value.has(revision.version)) continue;
        report.add(
          'DISTR-10.3',
          key,
          `soldeer.xyz serves ${project}~${revision.version}, but npmjs.com does not serve ${name}@${revision.version}`,
        );
      }
    } catch (error) {
      report.undecided.push(`${key}: ${message(error)}`);
    }
  }
  return report.result();
}

// ---------------------------------------------------------------------------------------------------------------------
// DISTR-11: Git holds every release from git.history.since on its layout, main only forward, only mirror commits.
// ---------------------------------------------------------------------------------------------------------------------

const RELEASE_TAG = /^refs\/tags\/v(\d+\.\d+\.\d+)$/;
const PRERELEASE_TAG = /^refs\/tags\/v\d+\.\d+\.\d+-[0-9A-Za-z.-]+$/;
const MIRROR_MERGE = /^Merge pull request #\d+ from \S+\/mirror-v\d+\.\d+\.\d+$/;

export async function inspectGit(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: DestinationOptions = {},
): Promise<DestinationInspection> {
  const report = new Report();
  const readers = options.readers ?? NETWORK_READERS;
  const sources = options.sources ?? repositorySources(workspaceRoot);
  const withGit = (distribution: Distribution): boolean => distribution.git !== undefined;
  for (const [key, distribution] of entriesWith(manifest, report, options.keys, withGit, 'git')) {
    const git = distribution.git;
    if (git === undefined) continue;
    // A two-way destination is DISTR-12's: named only when it was asked for.
    if (git.sync.mode === 'two-way') {
      if (options.keys !== undefined) {
        report.undecided.push(`${key}: a two-way destination: check distribution git-sync (DISTR-12)`);
      }
      continue;
    }
    if (git.content.kind !== 'tree') {
      report.undecided.push(`${key}: the ${git.content.kind} content kind has no one-way render`);
      continue;
    }
    const releases = releasesFrom(manifest, report, sources, key, git.history.since, options.release);
    if (releases === undefined) continue;
    let fetched: Awaited<ReturnType<DestinationReaders['fetchRepository']>>;
    try {
      fetched = await readers.fetchRepository(git.repository);
    } catch (error) {
      report.undecided.push(`${key}: ${git.repository} cannot be fetched: ${message(error)}`);
      continue;
    }
    try {
      judgeGit(report, key, git, releases, fetched, sources, options.release === undefined);
      if (distribution.npm?.release === 'here') {
        await judgeNpmFirst(report, key, releases, fetched.refs, readers, sources);
      }
    } catch (error) {
      report.undecided.push(`${key}: ${message(error)}`);
    } finally {
      fetched.dispose();
    }
  }
  return report.result();
}

type GitDestination = NonNullable<Distribution['git']>;

function judgeGit(
  report: Report,
  key: string,
  git: GitDestination,
  releases: readonly ReleaseRef[],
  fetched: Awaited<ReturnType<DestinationReaders['fetchRepository']>>,
  sources: DestinationSources,
  all: boolean,
): void {
  const before = report.violations.length;
  const { refs } = fetched;
  const branchOf = (version: string): string =>
    git.history.layout === 'lines'
      ? `refs/heads/release/${version.split('.').slice(0, 2).join('.')}.x`
      : 'refs/heads/main';
  const isAncestor = (commit: string, ref: string): boolean => {
    try {
      fetched.git(['merge-base', '--is-ancestor', commit, ref]);
      return true;
    } catch {
      return false;
    }
  };
  const treeOfCommit = (commit: string): string => fetched.git(['rev-parse', `${commit}^{tree}`]).trim();

  // DISTR-11.1 and 11.2: each release is tagged, where the layout puts it, with the render's files.
  for (const release of releases) {
    const tagged = refs.get(`refs/tags/${release.tag}`);
    if (tagged === undefined) {
      report.add('DISTR-11.1', key, `${git.repository} has no tag ${release.tag}`);
      continue;
    }
    const branch = branchOf(release.version);
    if (!refs.has(branch) || !isAncestor(tagged, branch)) {
      report.add(
        'DISTR-11.2',
        key,
        `the tag ${release.tag} (${tagged}) is not on ${branch.replace('refs/heads/', '')}`,
      );
    }
    if (treeOfCommit(tagged) !== sources.tree(key, release.tag)) {
      report.add(
        'DISTR-11.2',
        key,
        `the tag ${release.tag} (${tagged}) does not hold exactly the render of ${release.tag}`,
      );
    }
  }
  if (!all) {
    if (report.violations.length === before)
      report.checked.push(`${key}: ${git.repository} holds ${releases[0]?.tag ?? ''}`);
    return;
  }

  // DISTR-11.1: a prerelease tag is a finding.
  for (const ref of [...refs.keys()].filter((name) => PRERELEASE_TAG.test(name)).sort()) {
    report.add('DISTR-11.1', key, `${git.repository} holds the prerelease tag ${ref.replace('refs/tags/', '')}`);
  }

  // DISTR-11.4, after the fact: under lines, main is at the highest release the destination holds.
  const tags = [...refs.keys()]
    .map((ref) => RELEASE_TAG.exec(ref)?.[1])
    .filter((version): version is string => version !== undefined && parseVersion(version) !== undefined)
    .sort((a, b) => compareVersions(parseVersion(a) as ParsedVersion, parseVersion(b) as ParsedVersion));
  const highest = tags.at(-1);
  if (git.history.layout === 'lines' && highest !== undefined) {
    const main = refs.get('refs/heads/main');
    const highestCommit = refs.get(`refs/tags/v${highest}`);
    if (main === undefined || highestCommit === undefined || treeOfCommit(main) !== treeOfCommit(highestCommit)) {
      report.add(
        'DISTR-11.4',
        key,
        `main (${main ?? 'absent'}) is not at the highest release v${highest} (${highestCommit ?? '?'})`,
      );
    }
  }

  // DISTR-11.5, with one-way: every commit on an owned ref is a mirror commit, a merge of mirror-<tag>, or main's
  // first commit made by the mirror.
  if (git.sync.mode !== 'one-way') {
    report.undecided.push(`${key}: DISTR-11.5 for ${git.sync.mode} needs the two-way states (plan step 3.11)`);
  } else {
    const releaseTrees = new Map(releases.map((release) => [sources.tree(key, release.tag), release.tag]));
    for (const version of tags) {
      try {
        releaseTrees.set(sources.tree(key, `v${version}`), `v${version}`);
      } catch {
        // a tag of the destination that is no release here: its commits are judged below
      }
    }
    const owned = [...refs.keys()].filter(
      (ref) =>
        ref === 'refs/heads/main' ||
        /^refs\/heads\/release\/\d+\.\d+\.x$/.test(ref) ||
        /^refs\/heads\/mirror-v\d+\.\d+\.\d+$/.test(ref) ||
        RELEASE_TAG.test(ref),
    );
    const log = owned.length === 0 ? '' : fetched.git(['log', '--format=%H %T %P%x09%s', ...owned]);
    const written = new Map<string, string>();
    for (const line of log.split('\n').filter(Boolean)) {
      const [head = '', subject = ''] = line.split('\t');
      const [commit = '', tree = '', ...parents] = head.split(' ');
      // DISTD-16, under -v: each commit on an owned ref, marked `mirror commit` or `not mirror`.
      if (parents.length === 0 && tree === EMPTY_TREE) {
        report.checked.push(`${key}: ${commit} not mirror: main's first commit, made by the mirror`);
        continue;
      }
      if (parents.length === 2 && MIRROR_MERGE.test(subject)) {
        report.checked.push(`${key}: ${commit} not mirror: the merge of mirror-<tag>`);
        continue;
      }
      const release = releaseTrees.get(tree);
      if (parents.length <= 1 && release !== undefined) {
        const twice = written.get(release);
        if (twice !== undefined && twice !== commit) {
          report.add('DISTR-11.5', key, `${release} is written twice: ${twice} and ${commit}`);
        }
        written.set(release, commit);
        report.checked.push(`${key}: ${commit} mirror commit of ${release}`);
        continue;
      }
      report.add(
        'DISTR-11.5',
        key,
        `${commit} ("${subject}") on an owned ref is not mirror: neither a mirror commit nor a merge of mirror-<tag>`,
      );
    }
  }
  if (report.violations.length === before) {
    report.checked.push(
      `${key}: ${git.repository} holds ${String(releases.length)} release(s) on its layout, only mirror commits`,
    );
  }
}

/** DISTR-11.6, after the fact: npm serves each release the Git destination holds. */
async function judgeNpmFirst(
  report: Report,
  key: string,
  releases: readonly ReleaseRef[],
  refs: ReadonlyMap<string, string>,
  readers: DestinationReaders,
  sources: DestinationSources,
): Promise<void> {
  const held = releases.filter((release) => refs.has(`refs/tags/${release.tag}`));
  if (held.length === 0) return;
  const name = sources.packageName(key);
  const versions = await readers.npmVersions(name);
  for (const release of held) {
    if (versions.kind === 'found' && versions.value.has(release.version)) continue;
    report.add(
      'DISTR-11.6',
      key,
      `the Git destination holds ${release.tag}, but npmjs.com does not serve ${name}@${release.version}`,
    );
  }
}

export const DESTINATION_CHECKS: Readonly<
  Record<
    DestinationKind,
    (workspaceRoot: string, manifest: NpmManifest, options?: DestinationOptions) => Promise<DestinationInspection>
  >
> = { exists: inspectExists, npm: inspectNpm, soldeer: inspectSoldeer, git: inspectGit };
