// A two-way Git destination (DISTD-10, DISTR-12): the `rendered` render (DISTD-06, from scaffold.ts), the import that
// reverses it (DISTD-11), the state of the destination, and the checks of DISTR-12. Ours is the payload at a commit of
// this repository, theirs the head of the destination's `main`, base `git.sync.base`.
//
// What differs between payloads comes from the entry: `git.destinationOnly`, and the owned values (DISTD-12), which
// the manifest and the payload's package.json decide. The network and the renders are injected, so that the offline
// suite reaches neither.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, matchesGlob } from 'node:path';

import { type NpmManifest, loadNpmManifest } from '../manifest.ts';
import { normalizeManifestKey } from './manifest-key.ts';
import type { SubRuleId, Violation } from './diagnostics.ts';
import {
  type DestinationReaders,
  type FetchedRepository,
  type FileSet,
  NETWORK_READERS,
  readTree,
  repositoryPath,
  trackedFiles,
  workspacePrefix,
} from './destinations.ts';
import { loadPackages } from './npm.ts';
import { renderPackageJson } from './publish-render.ts';
import { loadVersions } from './versions.ts';

export type SyncState = 'no base' | 'rewritten' | 'in sync' | 'ahead' | 'behind' | 'diverged';

/** The generated file of a `rendered` render: never a compared file (DISTD-07). */
export const GENERATED_FILES: ReadonlySet<string> = new Set(['package-lock.json']);

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;

/** A `file:` link of the payload's package.json, and the VERSD-03 range the render writes in its place. */
export type Link = { readonly field: string; readonly name: string; readonly from: string; readonly to: string };

/** The render of a `rendered` entry at a commit, without its generated lockfile, and what decides its owned values. */
export type Rendered = {
  readonly files: FileSet;
  readonly links: readonly Link[];
  /** The dependencies `npm-manifest.json#dependencies.pinned` names, at that commit (NR-21). */
  readonly pinned: ReadonlySet<string>;
};

/** This repository, injected: the render of the entry at a commit, and the commit ours is at. */
export type TwoWaySources = {
  readonly render: (key: string, commit: string) => Rendered;
  readonly head: () => string;
};

export type TwoWayEntry = {
  readonly key: string;
  readonly repository: string;
  readonly base: string | null;
  readonly baseSource: string | null;
  readonly destinationOnly: readonly string[];
};

/** One owned value of theirs that differs (DISTD-12): the file, the field, both values, and who owns it. */
export type OwnedChange = {
  readonly file: string;
  readonly field: string;
  readonly from: string | undefined;
  readonly to: string | undefined;
  readonly owner: string;
};

export type GitSyncInspection = {
  readonly checked: readonly string[];
  readonly violations: readonly Violation[];
  readonly undecided: readonly string[];
  /** The state of each entry, and what is reported without being a finding. */
  readonly notes: readonly string[];
  /** The destination-only files of theirs (DISTD-13), one line each, for -v. */
  readonly destinationOnlyFiles: readonly string[];
};

// ---------------------------------------------------------------------------------------------------------------------
// The render, the import, and the compared files
// ---------------------------------------------------------------------------------------------------------------------

export function isDestinationOnly(path: string, globs: readonly string[]): boolean {
  return globs.some((glob) => matchesGlob(path, glob));
}

/** The compared files of a render or a destination commit (DISTD-07): no generated file, no destination-only one. */
export function comparedFiles(files: FileSet, destinationOnly: readonly string[]): FileSet {
  return new Map(
    [...files].filter(([path]) => !GENERATED_FILES.has(path) && !isDestinationOnly(path, destinationOnly)),
  );
}

/** The paths whose bytes differ, or that one side lacks, sorted. */
export function differingPaths(left: FileSet, right: FileSet): readonly string[] {
  const paths = new Set([...left.keys(), ...right.keys()]);
  return [...paths].filter((path) => !(left.get(path)?.equals(right.get(path) ?? Buffer.alloc(0)) ?? false)).sort();
}

function formatJson(value: unknown): Buffer {
  return Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
}

type PackageJson = Record<string, unknown> & { [field: string]: unknown };

function parsePackageJson(bytes: Buffer | undefined): PackageJson | undefined {
  if (bytes === undefined) return undefined;
  try {
    return JSON.parse(bytes.toString('utf8')) as PackageJson;
  } catch {
    return undefined;
  }
}

function dependencyRange(json: PackageJson | undefined, field: string, name: string): string | undefined {
  const block = json?.[field];
  if (typeof block !== 'object' || block === null) return undefined;
  const value = (block as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : undefined;
}

function withRange(json: PackageJson, field: string, name: string, range: string): PackageJson {
  const block = json[field];
  if (typeof block !== 'object' || block === null) return json;
  if (!(name in block)) return json;
  return { ...json, [field]: { ...(block as Record<string, unknown>), [name]: range } };
}

/**
 * The import of theirs (DISTD-11): its compared files, each as is, except that in package.json a range on another
 * payload goes back to its `file:` link. The lockfile and the destination-only files are skipped.
 */
export function importTheirs(theirs: FileSet, rendered: Rendered, destinationOnly: readonly string[]): FileSet {
  const imported = new Map(comparedFiles(theirs, destinationOnly));
  const json = parsePackageJson(imported.get('package.json'));
  if (json !== undefined) {
    let back = json;
    for (const link of rendered.links) back = withRange(back, link.field, link.name, link.from);
    imported.set('package.json', formatJson(back));
  }
  return imported;
}

/** The `rendered` render (DISTD-06) of files of the payload: each `file:` link rendered to its range. */
export function renderFiles(files: FileSet, rendered: Rendered): FileSet {
  const out = new Map(files);
  const json = parsePackageJson(out.get('package.json'));
  if (json !== undefined) {
    let forward = json;
    for (const link of rendered.links) {
      if (dependencyRange(forward, link.field, link.name) === link.from) {
        forward = withRange(forward, link.field, link.name, link.to);
      }
    }
    out.set('package.json', formatJson(forward));
  }
  return out;
}

/** The owned values of a package.json (DISTD-12), by field, with their owner. */
function ownedValues(
  json: PackageJson | undefined,
  rendered: Rendered,
): ReadonlyMap<string, { readonly value: string | undefined; readonly owner: string }> {
  const values = new Map<string, { readonly value: string | undefined; readonly owner: string }>();
  const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
  values.set('version', { value: text(json?.['version']), owner: 'versions.json, the central version (VERSD-01)' });
  values.set('name', { value: text(json?.['name']), owner: 'the manifest entry' });
  for (const field of DEPENDENCY_FIELDS) {
    for (const name of rendered.pinned) {
      const value = dependencyRange(json, field, name);
      if (value !== undefined) {
        values.set(`${field}.${name}`, { value, owner: 'npm-manifest.json#dependencies.pinned (NR-21)' });
      }
    }
  }
  for (const link of rendered.links) {
    values.set(`${link.field}.${link.name}`, {
      value: dependencyRange(json, link.field, link.name),
      owner: `the file: link ${link.from}, rendered to its range (VERSD-03)`,
    });
  }
  return values;
}

/** The owned values that differ between two package.json files of the destination (DISTR-12.4). */
export function ownedChanges(before: FileSet, after: FileSet, rendered: Rendered): readonly OwnedChange[] {
  const from = ownedValues(parsePackageJson(before.get('package.json')), rendered);
  const to = ownedValues(parsePackageJson(after.get('package.json')), rendered);
  const changes: OwnedChange[] = [];
  for (const [field, { value, owner }] of from) {
    const now = to.get(field)?.value;
    if (now !== value) changes.push({ file: 'package.json', field, from: value, to: now, owner });
  }
  return changes;
}

/** The state of a two-way destination (DISTD-10), in the order of its definition. */
export function syncState(input: {
  readonly hasBase: boolean;
  readonly descends: boolean;
  readonly theirsChanged: boolean;
  readonly oursChanged: boolean;
}): SyncState {
  if (!input.hasBase) return 'no base';
  if (!input.descends) return 'rewritten';
  if (!input.theirsChanged) return input.oursChanged ? 'ahead' : 'in sync';
  return input.oursChanged ? 'diverged' : 'behind';
}

// ---------------------------------------------------------------------------------------------------------------------
// This repository and the destination
// ---------------------------------------------------------------------------------------------------------------------

function withScratch<T>(prefix: string, use: (scratch: string) => T): T {
  const scratch = mkdtempSync(join(tmpdir(), prefix));
  try {
    return use(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * The render of a `rendered` entry at a commit, as `scaffold` makes it: the tracked files of the payload, package.json
 * rendered with the manifest and the versions of that commit. The commit is extracted with `git archive`, outside this
 * repository; nothing is installed.
 */
export function renderAt(workspaceRoot: string, key: string, commit: string): Rendered {
  return withScratch('fhevm-npm-rendered-', (scratch) => {
    const prefix = workspacePrefix(workspaceRoot);
    const archive = join(scratch, 'git.tar');
    execFileSync('git', ['archive', '--output', archive, prefix === '' ? commit : `${commit}:${prefix}`], {
      cwd: workspaceRoot,
      stdio: 'pipe',
    });
    execFileSync('tar', ['-xf', archive, '-C', scratch], { stdio: 'pipe' });
    const manifest = loadNpmManifest(join(scratch, 'npm-manifest.json'));
    const packages = loadPackages(scratch, manifest);
    const pkg = packages.find((candidate) => candidate.key === key);
    if (pkg === undefined) throw new Error(`${key} is not an entry of npm-manifest.json at ${commit}`);
    const rendered = renderPackageJson(pkg, packages, loadVersions(scratch), { requireNpmDistribution: false });
    const files = new Map(trackedFiles(workspaceRoot, key, commit));
    files.set('package.json', formatJson(rendered.packageJson));
    return {
      files,
      links: rendered.replacements.map(({ field, name, from, to }) => ({ field, name, from, to })),
      pinned: new Set(Object.keys(manifest.dependencies?.pinned ?? {})),
    };
  });
}

export function repositorySources(workspaceRoot: string): TwoWaySources {
  return {
    render: (key, commit) => renderAt(workspaceRoot, key, commit),
    head: () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: workspaceRoot, encoding: 'utf8' }).trim(),
  };
}

/** The files of a commit of a fetched destination. */
export function filesOf(repository: FetchedRepository, commit: string): FileSet {
  return withScratch('fhevm-npm-theirs-', (scratch) => {
    const archive = join(scratch, 'theirs.tar');
    repository.git(['archive', '--output', archive, commit]);
    mkdirSync(join(scratch, 'tree'));
    execFileSync('tar', ['-xf', archive, '-C', join(scratch, 'tree')], { stdio: 'pipe' });
    return readTree(join(scratch, 'tree'));
  });
}

function succeeds(repository: FetchedRepository, args: readonly string[]): boolean {
  try {
    repository.git(args);
    return true;
  } catch {
    return false;
  }
}

/** The two-way entries of the manifest, or those of `keys`. */
export function twoWayEntries(manifest: NpmManifest, keys?: readonly string[]): readonly TwoWayEntry[] {
  const normalizedKeys = keys?.map(normalizeManifestKey);
  const entries: TwoWayEntry[] = [];
  for (const [key, entry] of Object.entries(manifest.packages)) {
    const git = entry.distribution?.git;
    if (git === undefined || git.sync.mode !== 'two-way') continue;
    if (normalizedKeys !== undefined && !normalizedKeys.includes(key)) continue;
    entries.push({
      key,
      repository: git.repository,
      base: git.sync.base ?? null,
      baseSource: git.sync.baseSource ?? null,
      destinationOnly: git.destinationOnly ?? [],
    });
  }
  return entries;
}

/** Everything one fetch tells about a two-way entry: the state, and the values the checks and the import need. */
export type SyncReading = {
  readonly entry: TwoWayEntry;
  readonly theirsCommit: string;
  readonly theirs: FileSet;
  readonly baseFiles: FileSet | undefined;
  readonly ours: Rendered;
  readonly oursCommit: string;
  readonly state: SyncState;
};

/** Reads the destination and ours, and decides the state. The caller disposes of `repository`. */
export function readSync(entry: TwoWayEntry, repository: FetchedRepository, sources: TwoWaySources): SyncReading {
  const theirsCommit = repository.refs.get('refs/heads/main');
  if (theirsCommit === undefined) throw new Error(`${entry.repository} has no main`);
  const theirs = filesOf(repository, theirsCommit);
  const oursCommit = sources.head();
  const ours = sources.render(entry.key, oursCommit);
  if (entry.base === null) {
    return { entry, theirsCommit, theirs, baseFiles: undefined, ours, oursCommit, state: 'no base' };
  }
  if (!succeeds(repository, ['cat-file', '-e', `${entry.base}^{commit}`])) {
    return { entry, theirsCommit, theirs, baseFiles: undefined, ours, oursCommit, state: 'rewritten' };
  }
  const baseFiles = filesOf(repository, entry.base);
  const compared = (files: FileSet): FileSet => comparedFiles(files, entry.destinationOnly);
  const state = syncState({
    hasBase: true,
    descends: succeeds(repository, ['merge-base', '--is-ancestor', entry.base, theirsCommit]),
    theirsChanged: differingPaths(compared(theirs), compared(baseFiles)).length > 0,
    oursChanged: differingPaths(compared(ours.files), compared(baseFiles)).length > 0,
  });
  return { entry, theirsCommit, theirs, baseFiles, ours, oursCommit, state };
}

// ---------------------------------------------------------------------------------------------------------------------
// check distribution git-sync (DISTR-12)
// ---------------------------------------------------------------------------------------------------------------------

export type GitSyncOptions = {
  readonly keys?: readonly string[];
  readonly readers?: Pick<DestinationReaders, 'fetchRepository'>;
  readonly sources?: TwoWaySources;
};

function short(commit: string): string {
  return commit.slice(0, 12);
}

export async function inspectGitSync(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: GitSyncOptions = {},
): Promise<GitSyncInspection> {
  const readers = options.readers ?? NETWORK_READERS;
  const sources = options.sources ?? repositorySources(workspaceRoot);
  const checked: string[] = [];
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const notes: string[] = [];
  const destinationOnlyFiles: string[] = [];
  const add = (subRule: SubRuleId, key: string, message: string, personDecides = false): void => {
    violations.push({
      rule: 'DISTR-12',
      subRule,
      packageKey: key,
      message: `${subRule}: ${message}`,
      ...(personDecides ? { personDecides: true } : {}),
    });
  };
  const matched = twoWayEntries(manifest, options.keys);
  if (options.keys !== undefined) {
    const matchedKeys = new Set(matched.map((entry) => entry.key));
    for (const requested of options.keys.map(normalizeManifestKey)) {
      if (!matchedKeys.has(requested)) {
        undecided.push(`${requested} has no two-way git destination`);
      }
    }
  }
  for (const entry of matched) {
    let repository: FetchedRepository;
    try {
      repository = await readers.fetchRepository(entry.repository);
    } catch (error) {
      undecided.push(`${entry.key}: ${entry.repository} cannot be fetched: ${(error as Error).message}`);
      continue;
    }
    try {
      const reading = readSync(entry, repository, sources);
      checked.push(entry.key);
      notes.push(
        `${entry.key}: ${reading.state} (theirs ${short(reading.theirsCommit)}, ours ${short(reading.oursCommit)}, ` +
          `base ${entry.base === null ? 'null' : short(entry.base)})`,
      );
      // DISTR-12.5, on the render of ours: a file of the content that matches a glob has two owners.
      for (const path of reading.ours.files.keys()) {
        if (isDestinationOnly(path, entry.destinationOnly)) {
          add('DISTR-12.5', entry.key, `${path} is in the render and matches git.destinationOnly: one file, one owner`);
        }
      }
      for (const path of [...reading.theirs.keys()].sort()) {
        if (isDestinationOnly(path, entry.destinationOnly)) destinationOnlyFiles.push(`${entry.key}: ${path}`);
      }
      for (const glob of entry.destinationOnly) {
        if (![...reading.theirs.keys()].some((path) => matchesGlob(path, glob))) {
          notes.push(`${entry.key}: git.destinationOnly ${glob} matches nothing in theirs`);
        }
      }
      if (reading.state === 'rewritten') {
        add(
          'DISTR-12.1',
          entry.key,
          `theirs (${short(reading.theirsCommit)}) does not descend from base: a person decides`,
          true,
        );
        continue;
      }
      const theirsCompared = comparedFiles(reading.theirs, entry.destinationOnly);
      if (reading.state === 'no base') {
        const differing = differingPaths(comparedFiles(reading.ours.files, entry.destinationOnly), theirsCompared);
        notes.push(
          `${entry.key}: the first write is an import; ${String(differing.length)} compared file(s) differ: ` +
            (differing.join(', ') || 'none'),
        );
        for (const change of ownedChanges(reading.ours.files, reading.theirs, reading.ours)) {
          notes.push(`${entry.key}: ${formatOwned(change, 'ours renders', 'theirs has')}`);
        }
        continue;
      }
      // DISTR-12.2: the base invariant, at baseSource.
      if (entry.baseSource === null) {
        add('DISTR-12.2', entry.key, 'git.sync.base is set but git.sync.baseSource is null');
      } else {
        try {
          const atSource = comparedFiles(sources.render(entry.key, entry.baseSource).files, entry.destinationOnly);
          const differing = differingPaths(atSource, comparedFiles(reading.baseFiles!, entry.destinationOnly));
          if (differing.length > 0) {
            add(
              'DISTR-12.2',
              entry.key,
              `the render at baseSource ${short(entry.baseSource)} differs from base ${short(entry.base!)}: ${differing.join(', ')}`,
            );
          }
        } catch (error) {
          undecided.push(`${entry.key}: the render at baseSource cannot be made: ${(error as Error).message}`);
        }
      }
      // DISTR-12.3: render(import(theirs)) = theirs, on compared files.
      const roundTrip = comparedFiles(
        renderFiles(importTheirs(reading.theirs, reading.ours, entry.destinationOnly), reading.ours),
        entry.destinationOnly,
      );
      const lost = differingPaths(roundTrip, theirsCompared);
      if (lost.length > 0) {
        add('DISTR-12.3', entry.key, `the render of the import of theirs differs from theirs: ${lost.join(', ')}`);
      }
      // DISTR-12.4: owned values changed in theirs since base stop an import; reported here.
      for (const change of ownedChanges(reading.baseFiles!, reading.theirs, reading.ours)) {
        notes.push(`${entry.key}: an import stops: ${formatOwned(change, 'base has', 'theirs has')}`);
      }
    } catch (error) {
      undecided.push(`${entry.key}: ${(error as Error).message}`);
    } finally {
      repository.dispose();
    }
  }
  return { checked, violations, undecided, notes, destinationOnlyFiles };
}

export function formatOwned(change: OwnedChange, before: string, after: string): string {
  return (
    `${change.file} ${change.field}: ${before} ${change.from ?? '(none)'}, ${after} ${change.to ?? '(none)'}; ` +
    `owned by ${change.owner}`
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// mirror import (DISTD-11)
// ---------------------------------------------------------------------------------------------------------------------

export type ImportOptions = {
  readonly dryRun: boolean;
  readonly readers?: Pick<DestinationReaders, 'fetchRepository'>;
  readonly sources?: TwoWaySources;
  readonly print?: (line: string) => void;
};

/** 0: imported, or nothing to import; 1: stopped, with the reason; 2: not decided (the destination cannot be read). */
export type ImportResult = 0 | 1 | 2;

function git(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = {}, input?: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    ...(input === undefined ? {} : { input }),
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

/**
 * A commit on `parent` whose payload folder holds exactly `files` (each a regular file, mode 100644): the commit of
 * this repository that holds the import of theirs, before ours is merged on top.
 */
function importCommit(
  workspaceRoot: string,
  path: string,
  parent: string,
  files: FileSet,
  message: readonly string[],
): string {
  return withScratch('fhevm-npm-import-', (scratch) => {
    const env = { GIT_INDEX_FILE: join(scratch, 'index') };
    git(workspaceRoot, ['read-tree', parent], env);
    git(workspaceRoot, ['rm', '-r', '-q', '-f', '--cached', '--ignore-unmatch', '--', path], env);
    for (const [file, bytes] of [...files].sort(([a], [b]) => a.localeCompare(b))) {
      const blob = join(scratch, 'blob');
      writeFileSync(blob, bytes);
      const sha = git(workspaceRoot, ['hash-object', '-w', blob]);
      git(workspaceRoot, ['update-index', '--add', '--cacheinfo', `100644,${sha},${path}/${file}`], env);
    }
    const tree = git(workspaceRoot, ['write-tree'], env);
    return git(workspaceRoot, [
      'commit-tree',
      tree,
      '-p',
      parent,
      ...message.flatMap((paragraph) => ['-m', paragraph]),
    ]);
  });
}

/** npm-manifest.json with the entry's `git.sync.base` and `git.sync.baseSource` set; the rest of the text unchanged. */
export function recordBase(manifestText: string, key: string, base: string, baseSource: string): string {
  const normalizedKey = normalizeManifestKey(key);
  const start = manifestText.indexOf(`"${normalizedKey}": {`);
  if (start < 0) throw new Error(`${normalizedKey} is not in npm-manifest.json`);
  const sync = manifestText.indexOf('"sync": {', start);
  const end = manifestText.indexOf('}', sync);
  if (sync < 0 || end < 0) throw new Error(`${normalizedKey} has no git.sync in npm-manifest.json`);
  const block = manifestText
    .slice(sync, end)
    .replace(/"base": (null|"[0-9a-f]{40}")/, `"base": "${base}"`)
    .replace(/"baseSource": (null|"[0-9a-f]{40}")/, `"baseSource": "${baseSource}"`);
  return `${manifestText.slice(0, sync)}${block}${manifestText.slice(end)}`;
}

/**
 * `mirror import <key>`: theirs into the payload, in this repository, as a merge (DISTD-11). A commit on baseSource
 * (on HEAD with no base) holds exactly the import of theirs; it is merged into HEAD with --no-ff, and the merge
 * commit records base = theirs and baseSource = that commit. A conflict stops the run with the merge in progress and
 * the record staged, for a person to resolve and commit. With --dry-run, nothing is written.
 */
export async function importInto(
  workspaceRoot: string,
  manifest: NpmManifest,
  key: string,
  options: ImportOptions,
): Promise<ImportResult> {
  const print = options.print ?? ((line: string) => console.log(line));
  const normalizedKey = normalizeManifestKey(key);
  const entry = twoWayEntries(manifest, [normalizedKey])[0];
  if (entry === undefined) {
    print(`mirror import: ${normalizedKey} has no two-way git destination`);
    return 1;
  }
  const sources = options.sources ?? repositorySources(workspaceRoot);
  let repository: FetchedRepository;
  try {
    repository = await (options.readers ?? NETWORK_READERS).fetchRepository(entry.repository);
  } catch (error) {
    print(`mirror import: ${entry.repository} cannot be fetched: ${(error as Error).message}`);
    return 2;
  }
  try {
    const reading = readSync(entry, repository, sources);
    print(`${entry.key}: ${reading.state} (theirs ${short(reading.theirsCommit)}, ours ${short(reading.oursCommit)})`);
    if (reading.state === 'rewritten') {
      print('mirror import: theirs does not descend from base: a person decides (DISTR-12.1)');
      return 1;
    }
    if (reading.state === 'in sync' || reading.state === 'ahead') {
      print(`nothing to import: theirs has not changed since base${reading.state === 'ahead' ? '; next: a push' : ''}`);
      return 0;
    }
    // Owned values: since base, a change stops the import (DISTR-12.4); with no base, ours keeps them, reported.
    const owned =
      reading.baseFiles === undefined
        ? ownedChanges(reading.ours.files, reading.theirs, reading.ours)
        : ownedChanges(reading.baseFiles, reading.theirs, reading.ours);
    if (reading.baseFiles !== undefined && owned.length > 0) {
      for (const change of owned) print(`  ${formatOwned(change, 'base has', 'theirs has')}`);
      print('mirror import: theirs changed a value this repository owns since base: nothing was written (DISTR-12.4)');
      return 1;
    }
    for (const change of owned)
      print(`  first import, ours keeps: ${formatOwned(change, 'ours renders', 'theirs has')}`);
    const skipped = [...reading.theirs.keys()].filter(
      (path) => GENERATED_FILES.has(path) || isDestinationOnly(path, entry.destinationOnly),
    );
    if (skipped.length > 0) print(`  skipped (generated or destination-only): ${skipped.sort().join(', ')}`);
    let imported = importTheirs(reading.theirs, reading.ours, entry.destinationOnly);
    if (reading.baseFiles === undefined && owned.length > 0) imported = keepOwned(imported, reading.ours);
    const path = repositoryPath(workspaceRoot, entry.key);
    const parent = entry.baseSource ?? reading.oursCommit;
    const oursFiles = new Map(trackedFiles(workspaceRoot, entry.key, reading.oursCommit));
    const changed = differingPaths(oursFiles, imported);
    print(`  ${String(changed.length)} file(s) of ${path} change: ${changed.join(', ') || 'none'}`);
    print(
      `  record: git.sync.base ${reading.theirsCommit}, git.sync.baseSource the import commit, on ${short(parent)}`,
    );
    if (options.dryRun) {
      print('DRY RUN, would: commit the import of theirs, merge it with --no-ff, and record base in the merge commit');
      return 0;
    }
    if (git(workspaceRoot, ['status', '--porcelain', '--untracked-files=no']) !== '') {
      print('mirror import: the working tree has changes: commit or stash them first');
      return 1;
    }
    const source = importCommit(workspaceRoot, path, parent, imported, [
      `import ${entry.repository} ${reading.theirsCommit}`,
      `${path} holds exactly the import of theirs (DISTD-11), before ours is merged on top.`,
    ]);
    print(`  import commit ${source} on ${parent}`);
    const merged = spawnSync('git', ['merge', '--no-ff', '--no-commit', source], {
      cwd: workspaceRoot,
      encoding: 'utf8',
    });
    const manifestPath = join(workspaceRoot, 'npm-manifest.json');
    writeFileSync(
      manifestPath,
      recordBase(readFileSync(manifestPath, 'utf8'), entry.key, reading.theirsCommit, source),
    );
    git(workspaceRoot, ['add', 'npm-manifest.json']);
    if (merged.status !== 0) {
      print(`${merged.stdout}${merged.stderr}`.trim());
      print('mirror import: the merge has conflicts: resolve them, keep the staged npm-manifest.json, then git commit');
      return 1;
    }
    git(workspaceRoot, [
      'commit',
      '-q',
      '-m',
      `Merge the import of ${entry.repository} ${short(reading.theirsCommit)}`,
      '-m',
      `git.sync.base ${reading.theirsCommit}, git.sync.baseSource ${source}.`,
    ]);
    print(
      `imported: base ${reading.theirsCommit}, baseSource ${source}, merged in ${git(workspaceRoot, ['rev-parse', 'HEAD'])}`,
    );
    return 0;
  } catch (error) {
    print(`mirror import: ${(error as Error).message}`);
    return 2;
  } finally {
    repository.dispose();
  }
}

/** The first import keeps ours' owned values in package.json: they are this repository's to decide. */
function keepOwned(imported: FileSet, ours: Rendered): FileSet {
  const theirs = parsePackageJson(imported.get('package.json'));
  const mine = parsePackageJson(ours.files.get('package.json'));
  if (theirs === undefined || mine === undefined) return imported;
  let kept: PackageJson = { ...theirs, version: mine['version'], name: mine['name'] };
  for (const field of DEPENDENCY_FIELDS) {
    for (const name of ours.pinned) {
      const range = dependencyRange(mine, field, name);
      if (range !== undefined) kept = withRange(kept, field, name, range);
    }
  }
  for (const link of ours.links) kept = withRange(kept, link.field, link.name, link.from);
  const out = new Map(imported);
  out.set('package.json', formatJson(kept));
  return out;
}
