// Writes the TypeScript that is shared verbatim between workspace members, from the one source of truth
// to every destination that lists it. `check-vendored-origin` reads the same mapping; this is the writer.
//
// A destination is normally byte-identical to its source: no header is prepended, because each file names
// its own provenance on line 1, and no import is rewritten, because these files import only bare
// specifiers or siblings. The exception is a `rewrites` list, for a destination that already depends on
// the package the source only describes — see `expectedVendoredContent`, which both sides share so a
// write and a check can never disagree about what a destination should contain.
//
// Destinations take a SUBSET of the source on purpose, so a file at the source that no destination lists
// is not a failure. What IS a failure: a file a destination lists but the source lacks, a missing
// destination directory, a rewrite that did not apply, and a run that touched nothing at all — an empty
// mapping compares clean, which looks exactly like success.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

import type { NpmManifest } from '../manifest.ts';
import {
  type CommonDestination,
  type PinnedVendoredTarget,
  expectedVendoredContent,
  localVendoredManifest,
  pinnedAt,
  pinnedVendoredTargets,
  sourceFileName,
} from './checks/vendored.ts';
import { bumpInstruction } from './bump-selector.ts';
import type { SubRuleId, Violation } from './diagnostics.ts';
import { vendoredDigest } from './vendored-digest.ts';
import {
  type Downloader,
  type PinnedSource,
  PinnedTreeDownloadError,
  PinnedTreeValueError,
  pinnedTreeCacheRoot,
  withPinnedTree,
} from './vendored-download.ts';

/** Progress sink. Supplied only in verbose mode, so a quiet run stays silent until its report. */
export type ProgressLogger = (message: string) => void;

export type SyncVendoredOptions = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
  readonly check: boolean;
  /** Download the pinned tree and print the digest it implies, writing nothing. */
  readonly digest?: boolean;
  /**
   * CI mode: a pin whose source says `"ci": "digest-only"` is checked against its recorded digest and not
   * downloaded, because CI cannot read its repository. Every other pin is synced as usual.
   */
  readonly ci?: boolean;
  readonly onProgress?: ProgressLogger;
};
export type SyncPinnedOptions = SyncVendoredOptions & {
  /** Restricts the run to the pinned targets this accepts. `bump vendored` passes "same repository". */
  readonly only?: (target: PinnedVendoredTarget) => boolean;
  /** How a pinned tree is fetched. Tests serve archives from disk; the default is the GitHub API through `gh`. */
  readonly download?: Downloader;
  /** Where fetched trees are kept. Tests MUST pass their own: the cache is keyed by repository and
   *  commit alone, so a test serving a fake tree under a real commit would poison every later real run. */
  readonly cacheRoot?: string;
};

export type SyncVendoredResult = {
  readonly inspected: number;
  readonly destinations: readonly string[];
  readonly written: readonly string[];
  /** What the run did not do, such as a pin it did not compare with upstream in CI mode. */
  readonly notes: readonly string[];
  readonly violations: readonly Violation[];
};

const RULE = 'vendored-sync';

/**
 * What `--ci` leaves undecided on a digest-only source. It still writes and exits 0, as the writer `make generate`
 * runs in CI; deciding VENDR-03 is `check --rule VENDR-03`'s job, so the note names what this run did not decide.
 */
const CI_UNDECIDED =
  'Its copies match the recorded digest (VENDR-02.2); VENDR-03.1 to VENDR-03.4 are not decided. Run ' +
  "'fhevm-npm sync vendored' where gh can read that repository to decide VENDR-03.1 to VENDR-03.3.";

/** The deployed tree a pinned entry takes its files' content from, as npm-manifest.json declares it. */
export type DeployedSource = NonNullable<PinnedVendoredTarget['deployed']>;

/** The deployed files that are `source` code from older releases. */
export type DeployedFromOlder = NonNullable<PinnedVendoredTarget['deployedFromOlder']>;

/**
 * A pinned entry's sources of truth: `source` alone, or `source` deciding which files exist and `deployed`
 * what the files it publishes hold. `tag` is only for messages; a caller without one passes none.
 */
export type PinnedEntrySources = {
  readonly source: PinnedSource & {
    readonly tag?: string | undefined;
    readonly exclude?: readonly string[] | undefined;
  };
  readonly deployed?: DeployedSource | undefined;
  readonly deployedFromOlder?: DeployedFromOlder | undefined;
};

export function syncVendored(options: SyncVendoredOptions): SyncVendoredResult {
  const manifest = localVendoredManifest(options.manifest);
  const written: string[] = [];
  const violations: Violation[] = [];
  const result = (inspected: number): SyncVendoredResult => ({
    inspected,
    destinations: manifest.destinations.flatMap((destination) => destination.to),
    written,
    notes: [],
    violations,
  });

  // No local copy, nothing to sync. Copies that disagree on their source, or a source that is not there, leave
  // nothing to compare against: one finding, and no file is read.
  const [source, ...others] = manifest.sources;
  if (source === undefined) return result(0);
  if (others.length > 0) {
    const listed = manifest.sources.map((each) => `./${each}`).join(', ');
    violations.push({
      rule: RULE,
      subRule: 'VENDR-01.2',
      packageKey: '.',
      message: `local vendored copies disagree on their source: ${listed}`,
    });
    return result(0);
  }
  if (!existsSync(join(options.workspaceRoot, source))) {
    violations.push({ rule: RULE, packageKey: '.', message: `vendored source './${source}' does not exist` });
    return result(0);
  }

  let inspected = 0;

  for (const destination of manifest.destinations) {
    for (const to of destination.to) {
      const startedAt = performance.now();
      options.onProgress?.(`→ ${to} (${String(destination.files.length)} file(s), from ${source})`);
      for (const file of destination.files) {
        inspected += 1;
        const relativePath = `${to}/${file}`;
        const before = written.length;
        const problem = syncOne(options, source, destination, to, file, written);
        if (problem !== undefined) {
          violations.push({ rule: RULE, packageKey: to, message: `${relativePath}: ${problem}` });
          options.onProgress?.(`   ❌ ${relativePath}`);
        } else {
          options.onProgress?.(`   ${written.length > before ? '↻' : '✅'} ${relativePath}`);
        }
      }
      options.onProgress?.(`   ${elapsed(startedAt)}`);
    }
  }

  // An empty mapping would report no differences, which reads as success. It is a manifest bug.
  if (inspected === 0) {
    throw new Error('npm-manifest.json listed no local vendored files — the run would have passed vacuously');
  }

  return result(inspected);
}

/** Syncs one file, returning the reason it could not be produced or left in sync, or undefined. */
function syncOne(
  options: SyncVendoredOptions,
  source: string,
  destination: CommonDestination,
  to: string,
  file: string,
  written: string[],
): string | undefined {
  const sourceName = sourceFileName(destination, file);
  const sourceFile = join(options.workspaceRoot, source, sourceName);
  const destinationDirectory = join(options.workspaceRoot, to);
  const destinationFile = join(destinationDirectory, file);

  if (!existsSync(sourceFile)) {
    return sourceName === file
      ? `listed here but absent from ${source}`
      : `renamed from ${sourceName}, which is absent from ${source}`;
  }
  // A writer creates the folder it writes to; a check reports it missing.
  if (!existsSync(destinationDirectory)) {
    if (options.check) return 'destination directory does not exist';
    mkdirSync(destinationDirectory, { recursive: true });
  }

  const expectation = expectedVendoredContent(readFileSync(sourceFile, 'utf8'), destination, file);
  if (expectation.error !== undefined) {
    return expectation.error;
  }

  const actual = existsSync(destinationFile) ? readFileSync(destinationFile, 'utf8') : undefined;
  if (actual === expectation.content) {
    return undefined;
  }

  if (options.check) {
    return actual === undefined
      ? 'missing'
      : describeDifference(actual, expectation.content, `${source}/${sourceName}`);
  }

  writeFileSync(destinationFile, expectation.content);
  written.push(`${to}/${file}`);
  return undefined;
}

/** Names the first line that disagrees, so a failure points at a line rather than a file. */
function describeDifference(actual: string, expected: string, sourceLabel: string): string {
  const here = actual.split('\n');
  const want = expected.split('\n');
  const at = here.findIndex((line, index) => line !== want[index]);
  const index = at === -1 ? Math.min(here.length, want.length) : at;
  return (
    `differs from ${sourceLabel} at line ${String(index + 1)}: ` +
    `found ${JSON.stringify(here[index] ?? '(missing)')}, expected ${JSON.stringify(want[index] ?? '(missing)')}`
  );
}

////////////////////////////////////////////////////////////////////////////////
// Pinned destinations: Solidity taken from an external tree at a declared commit.
////////////////////////////////////////////////////////////////////////////////

/**
 * Writes every pinned vendored tree, and the `fhevm.vendoredFrom` block that records where it came from.
 *
 * Enumerates UPSTREAM rather than the destination, so bumping a tag adds files the new version
 * introduced and deletes ones it dropped. Reading the destination instead would only ever refresh what
 * is already there, which is the failure mode a manual bump already has.
 *
 * Writing into `pkg/src/contracts` is the sanctioned path: those files are read-only to a human editor
 * precisely because this is what produces them.
 */
export function syncPinnedVendored(options: SyncPinnedOptions): SyncVendoredResult {
  const targets = pinnedVendoredTargets(options.workspaceRoot, options.manifest).filter(
    (target) => options.only?.(target) ?? true,
  );
  const written: string[] = [];
  const notes: string[] = [];
  const violations: Violation[] = [];
  let inspected = 0;

  for (const target of targets) {
    // The digest mode answers what upstream implies, so it does not care what is on disk.
    if (options.digest === true) {
      inspected += reportUpstreamDigest(target, violations, options.download, options.cacheRoot);
      continue;
    }
    // A writer creates the folder it writes to; a check reports it missing.
    if (!existsSync(target.directory)) {
      if (options.check) {
        violations.push({ rule: 'NR-42a', packageKey: `./${targetLabel(target)}`, message: `destination missing` });
        continue;
      }
      mkdirSync(target.directory, { recursive: true });
    }
    const startedAt = performance.now();
    options.onProgress?.(`→ ${targetLabel(target)} (${target.source.from} at ${pinnedAt(target.source)})`);

    // Checking compares the recorded digest against the copies on disk: no download, no git, no
    // upstream repository. Writing is the only path that reaches the network, and CI mode keeps a
    // digest-only pin off it.
    if (options.check) {
      inspected += checkPinnedDigest(options, target, violations);
    } else if (isDigestOnlyInCi(options, target)) {
      inspected += checkDigestOnlyInCi(options, target, notes, violations);
    } else {
      inspected += syncPinnedTarget(options, target, written, notes, violations);
    }

    options.onProgress?.(`   ${elapsed(startedAt)}`);
  }

  return { inspected, destinations: targets.map((target) => target.relPath), written, notes, violations };
}

/** In CI mode, an entry whose only source CI cannot read is checked by digest and not downloaded at all. */
function isDigestOnlyInCi(options: SyncPinnedOptions, target: PinnedVendoredTarget): boolean {
  return options.ci === true && target.source.ci === 'digest-only' && target.deployed === undefined;
}

/**
 * The CI half of a digest-only pin: its copies against the recorded digest, and a note that upstream was
 * not read. The note is the point: a run that skipped a comparison must say so, or it reads as a pass.
 */
function checkDigestOnlyInCi(
  options: SyncPinnedOptions,
  target: PinnedVendoredTarget,
  notes: string[],
  violations: Violation[],
): number {
  const before = violations.length;
  const inspected = checkPinnedDigest(options, target, violations);

  if (violations.length === before) {
    notes.push(
      `${targetLabel(target)}: not compared with ${target.source.repository} at ${pinnedAt(target.source)} in CI mode, ` +
        `because npm-manifest.json sets "ci": "digest-only" on it. ${CI_UNDECIDED}`,
    );
  }

  return inspected;
}

/**
 * The digest a pinned tree implies: downloaded, formatted the way the copies are stored, and hashed —
 * computed from upstream, not from the copies on disk, so it says what the manifest SHOULD record rather
 * than what it currently does. `sync vendored --digest` prints it.
 */
export function upstreamDigest(
  source: PinnedEntrySources['source'],
  download?: Downloader,
  cacheRoot?: string,
): string {
  return upstreamEntryDigest({ source }, download, cacheRoot);
}

/**
 * The same for a whole entry, with both sources of truth when it has them. Throws when the sources do not
 * agree, because the digest of copies that cannot be written means nothing. `bump vendored` records it.
 */
export function upstreamEntryDigest(entry: PinnedEntrySources, download?: Downloader, cacheRoot?: string): string {
  const expected = expectedFromSources(entry, download, cacheRoot);
  if (expected.problems.length > 0) {
    throw new Error(expected.problems.map((problem) => problem.message).join('; '));
  }

  return contentsDigest(expected.contents);
}

/** The folder digest of copies holding `contents`, keyed by their path under the copy. */
export function contentsDigest(contents: ReadonlyMap<string, string>): string {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-digest-'));
  try {
    for (const [file, content] of contents) {
      mkdirSync(dirname(join(scratch, file)), { recursive: true });
      writeFileSync(join(scratch, file), content);
    }
    return vendoredDigest(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * One way the sources of a pinned copy disagree with the manifest, under the sub-rule it breaks; `unread` when a tree
 * could not be read at all, which decides nothing (VENDR-03 is then not decided).
 */
export type SourceProblem = {
  readonly message: string;
  readonly subRule: SubRuleId;
  readonly unread: boolean;
};

/** A tree that failed to read: a missing path the manifest names is a finding, any other failure leaves it unread. */
function readProblem(source: PinnedSource, error: unknown, subRule: SubRuleId): SourceProblem {
  return {
    message: unreadableTreeMessage(source, error),
    subRule,
    unread: !(error instanceof PinnedTreeValueError),
  };
}

/**
 * What the copies must hold, by file, and every way the sources disagree.
 *
 * `source` decides which files exist: every `.sol` file under its `from`, minus `exclude`. Without
 * `deployed`, it also decides their content. With `deployed`, each file the deployed tree publishes takes
 * its content from there, and must equal `source` at `source.commit`, or at its `deployedFromOlder`
 * release; the files it does not publish keep `source`'s content.
 *
 * Contents are formatted the way the copies are stored, which keeps the committed copy what forge would
 * produce and the digest stable against upstream whitespace.
 */
export function expectedFromSources(
  entry: PinnedEntrySources,
  download?: Downloader,
  cacheRoot?: string,
): { readonly contents: ReadonlyMap<string, string>; readonly problems: readonly SourceProblem[] } {
  const { source, deployed } = entry;
  const sourceLabel = `${source.repository} at ${pinnedAt(source)}`;

  let upstream: Map<string, string>;
  try {
    upstream = new Map(readTree(source, undefined, download, cacheRoot));
  } catch (error) {
    return { contents: new Map(), problems: [readProblem(source, error, 'VENDR-03.1')] };
  }

  const problems: SourceProblem[] = [];
  const found = (subRule: SubRuleId, message: string): void => {
    problems.push({ message, subRule, unread: false });
  };
  for (const file of source.exclude ?? []) {
    if (!upstream.has(file)) found('VENDR-03.1', `${file}: listed in exclude, but ${sourceLabel} has no such file`);
    upstream.delete(file);
  }
  if (upstream.size === 0) found('VENDR-03.1', `${source.from} holds no Solidity files`);
  if (deployed === undefined) return { contents: upstream, problems };

  let published: ReadonlyMap<string, string>;
  try {
    published = readDeployed(deployed, download, cacheRoot);
  } catch (error) {
    return { contents: new Map(), problems: [...problems, readProblem(deployed, error, 'VENDR-03.2')] };
  }

  const deployedLabel = `${deployed.repository} at ${deployed.tag}`;
  const olderOf = new Map(
    (entry.deployedFromOlder ?? []).flatMap((older) => older.files.map((file) => [file, older] as const)),
  );
  const contents = new Map(upstream);

  for (const [file, content] of published) {
    if (!upstream.has(file)) {
      found('VENDR-03.2', `${file}: deployed (${deployedLabel}), but ${sourceLabel} has no such file`);
      continue;
    }

    const older = olderOf.get(file);
    let reference: string | undefined;
    try {
      reference = older === undefined ? upstream.get(file) : readOlderFile(source, older, file, download, cacheRoot);
    } catch (error) {
      problems.push(readProblem({ ...source, commit: older?.commit ?? source.commit }, error, 'VENDR-03.2'));
      continue;
    }

    if (reference !== content) {
      found(
        'VENDR-03.2',
        older === undefined
          ? `${file}: the deployed copy (${deployedLabel}) differs from ${sourceLabel}; if it was deployed from ` +
              `an older upstream tag, list it in deployedFromOlder with that tag`
          : `${file}: the deployed copy (${deployedLabel}) differs from ${source.repository} at ${older.tag}`,
      );
    }
    contents.set(file, content);
  }

  for (const file of olderOf.keys()) {
    if (!published.has(file)) {
      found('VENDR-03.2', `${file}: listed in deployedFromOlder, but ${deployedLabel} does not deploy it`);
    }
  }

  return { contents, problems };
}

/** Every `.sol` file of a pinned tree, or only `only`, formatted, keyed by its path under `from`. */
function readTree(
  source: PinnedSource,
  only: ReadonlySet<string> | undefined,
  download?: Downloader,
  cacheRoot?: string,
): ReadonlyMap<string, string> {
  return withPinnedTree(
    source,
    (tree) =>
      new Map(
        solidityFilesUnder(tree)
          .filter((file) => only?.has(file) ?? true)
          .map((file) => [file, formatSolidity(readFileSync(join(tree, file), 'utf8'))]),
      ),
    download,
    cacheRoot,
  );
}

/** One file of `source` at an older release, formatted; an error when that release does not hold it. */
function readOlderFile(
  source: PinnedSource,
  older: DeployedFromOlder[number],
  file: string,
  download?: Downloader,
  cacheRoot?: string,
): string {
  const content = readTree({ ...source, commit: older.commit }, new Set([file]), download, cacheRoot).get(file);
  if (content === undefined) {
    throw new PinnedTreeValueError(`${source.from}/${file} does not exist in ${source.repository} at ${older.tag}`);
  }
  return content;
}

/** The files a deployed tree publishes, chosen by folder (see selectDeployedFiles), formatted. */
function readDeployed(
  deployed: DeployedSource,
  download?: Downloader,
  cacheRoot?: string,
): ReadonlyMap<string, string> {
  return withPinnedTree(
    deployed,
    (tree) =>
      new Map(
        [...selectDeployedFiles(tree, deployed)].map(([file, path]) => [
          file,
          formatSolidity(readFileSync(path, 'utf8')),
        ]),
      ),
    download,
    cacheRoot,
  );
}

/**
 * The deployed file behind each destination file, as an absolute path.
 *
 * The tree holds one folder per deployed contract, each with the sources it was compiled with under
 * `<folder>/contracts/`, and the same file can sit in several of them at different versions. A contract's
 * own file (`<folder>.sol`) comes from its own folder: that is the source of the bytecode deployed for it.
 * Any other file comes from the first folder of the list that holds it, so the order decides which copy
 * wins. Files outside `<folder>/contracts/` (`addresses/`, `@openzeppelin/`) are not read.
 */
export function selectDeployedFiles(tree: string, deployed: DeployedSource): ReadonlyMap<string, string> {
  const byFolder = deployed.folders.map((folder) => {
    const directory = join(tree, folder, 'contracts');
    if (!existsSync(directory)) {
      throw new PinnedTreeValueError(
        `${folder}/contracts does not exist in ${deployed.repository} at ${deployed.commit}`,
      );
    }

    return { folder, directory, files: new Set(solidityFilesUnder(directory)) };
  });

  const selected = new Map<string, string>();
  const allFiles = [...new Set(byFolder.flatMap(({ files }) => [...files]))].sort();

  for (const file of allFiles) {
    const holders = byFolder.filter(({ files }) => files.has(file));
    const own = holders.find(({ folder }) => basename(file) === `${folder}.sol`);
    const chosen = own ?? holders[0];

    if (chosen !== undefined) selected.set(file, join(chosen.directory, file));
  }

  return selected;
}

function reportUpstreamDigest(
  target: PinnedVendoredTarget,
  violations: Violation[],
  download?: Downloader,
  cacheRoot?: string,
): number {
  let digest: string;
  try {
    digest = upstreamEntryDigest(target, download, cacheRoot);
  } catch (error) {
    violations.push({
      rule: RULE,
      packageKey: `./${targetLabel(target)}`,
      message: `${error instanceof Error ? error.message : String(error)}`,
    });
    return 0;
  }

  const state =
    target.source.digest === digest
      ? ' (already recorded)'
      : target.source.digest === undefined
        ? ''
        : ` (npm-manifest.json currently records ${target.source.digest})`;
  console.log(`${target.packageKey} ${target.relPath} at ${pinnedAt(target.source)}: ${digest}${state}`);
  return 1;
}

function checkPinnedDigest(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): number {
  let actual: string;
  try {
    actual = vendoredDigest(target.directory);
  } catch (error) {
    violations.push({
      rule: 'NR-42a',
      packageKey: `./${targetLabel(target)}`,
      message: `${error instanceof Error ? error.message : String(error)}`,
    });
    return 0;
  }

  // A missing digest is the schema's finding (VENDR-01.3, `check json-schemas`), not this command's.
  if (target.source.digest === undefined) return 0;
  if (target.source.digest !== actual) {
    violations.push({
      rule: 'NR-42a',
      packageKey: `./${targetLabel(target)}`,
      message:
        `${target.relPath}: content is ${actual}, but npm-manifest.json records ${target.source.digest}. ` +
        `The copies were edited, or the pin moved — run 'fhevm-npm sync vendored' to rewrite them from ${pinnedAt(target.source)}.`,
    });
    return 1;
  }

  options.onProgress?.(`   ✅ ${targetLabel(target)} ${actual}`);
  return 1;
}

function syncPinnedTarget(
  options: SyncPinnedOptions,
  target: PinnedVendoredTarget,
  written: string[],
  notes: string[],
  violations: Violation[],
): number {
  if (target.deployed !== undefined && options.ci === true && target.source.ci === 'digest-only') {
    return syncDeployedOnlyInCi(options, target, target.deployed, written, notes, violations);
  }

  const expected = expectedFromSources(target, options.download, options.cacheRoot);
  if (expected.problems.length > 0) {
    for (const { message } of expected.problems) {
      violations.push({ rule: RULE, packageKey: `./${targetLabel(target)}`, message });
    }
    return 0;
  }

  writeExpected(options, target, expected.contents, written);
  removeStale(options, target, [...expected.contents.keys()], written, violations);
  writeVendoredFrom(options, target, violations);
  reportDigest(options, target, violations);

  return expected.contents.size;
}

/**
 * The CI half of an entry whose `source` CI cannot read: the copies of the files the deployed tree
 * publishes are compared with it, and everything else rests on the digest. The note names what was not
 * checked, because a run that skipped a comparison must say so, or it reads as a pass.
 */
function syncDeployedOnlyInCi(
  options: SyncPinnedOptions,
  target: PinnedVendoredTarget,
  deployed: DeployedSource,
  written: string[],
  notes: string[],
  violations: Violation[],
): number {
  let published: ReadonlyMap<string, string>;
  try {
    published = readDeployed(deployed, options.download, options.cacheRoot);
  } catch (error) {
    violations.push({
      rule: RULE,
      packageKey: `./${targetLabel(target)}`,
      message: unreadableTreeMessage(deployed, error),
    });
    return 0;
  }

  writeExpected(options, target, published, written);
  writeVendoredFrom(options, target, violations);

  const before = violations.length;
  reportDigest(options, target, violations);
  if (violations.length === before) {
    notes.push(
      `${targetLabel(target)}: compared with ${deployed.repository} at ${deployed.tag}, but not with ` +
        `${target.source.repository} at ${pinnedAt(target.source)} in CI mode, because npm-manifest.json sets "ci": ` +
        `"digest-only" on its source. ${CI_UNDECIDED}`,
    );
  }

  return published.size;
}

/** Writes each file whose copy differs from the expected content, and records it. */
function writeExpected(
  options: SyncPinnedOptions,
  target: PinnedVendoredTarget,
  contents: ReadonlyMap<string, string>,
  written: string[],
): void {
  for (const [file, content] of contents) {
    const destinationFile = join(target.directory, file);
    if (existsSync(destinationFile) && readFileSync(destinationFile, 'utf8') === content) {
      options.onProgress?.(`   ✅ ${targetLabel(target)}/${file}`);
      continue;
    }
    mkdirSync(dirname(destinationFile), { recursive: true });
    writeFileSync(destinationFile, content);
    written.push(`${target.relPath}/${file}`);
    options.onProgress?.(`   ↻ ${targetLabel(target)}/${file}`);
  }
}

/**
 * Why a pinned tree could not be read. A failed download is reported as it is: it never reached the
 * cache, so a hint about the cache would send the reader the wrong way. A path the manifest names and a
 * read tree does not hold is no read failure at all: its message is the finding.
 */
export function unreadableTreeMessage(source: PinnedSource, error: unknown): string {
  const reason = `unable to read ${source.repository} at ${source.commit}: ${
    error instanceof Error ? error.message : String(error)
  }`;

  // The tree was read: the manifest names a path it does not hold. That is the finding, whole.
  if (error instanceof PinnedTreeValueError) return error.message;
  if (error instanceof PinnedTreeDownloadError) return reason;

  // A commit is immutable, so the tree is downloaded once and kept. The cache lives in the system temp
  // directory, which macOS prunes on a schedule — and it prunes FILES while leaving the directories. The
  // cache downloads a slot again when its number of files changed, so this hint is for what that count
  // cannot see. Clearing the cache costs one re-download.
  return (
    `${reason}. If this looks like the pinned tree is empty, the download cache was probably pruned: ` +
    `delete ${pinnedTreeCacheRoot()} and run again.`
  );
}

/**
 * The digest of what was just written, checked against the recorded one. Never written here: `bump vendored` is the
 * one writer of a digest, from upstream, in one diff you read (NR-42a).
 */
function reportDigest(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): void {
  const digest = vendoredDigest(target.directory);
  // A missing digest is the schema's finding (VENDR-01.3, `check json-schemas`), not this command's.
  if (target.source.digest === undefined) return;
  if (target.source.digest === digest) {
    options.onProgress?.(`   ✅ ${targetLabel(target)} ${digest}`);
    return;
  }
  violations.push({
    rule: 'NR-42a',
    packageKey: `./${targetLabel(target)}`,
    message:
      `${target.relPath}: recorded digest is ${target.source.digest}, ` +
      `content is ${digest} — ${bumpInstruction(options.manifest, target.packageKey, target.source)}`,
  });
}

function formatSolidity(source: string): string {
  return execFileSync('forge', ['fmt', '--raw', '-'], { encoding: 'utf8', input: source });
}

/**
 * Files the destination holds that are not the copy's files: one the pinned tree no longer has, or any file that is
 * not `.sol`. A bump must prune them, or the folder digest is not the recorded one (VENDR-02.2).
 */
function removeStale(
  options: SyncPinnedOptions,
  target: PinnedVendoredTarget,
  upstream: readonly string[],
  written: string[],
  violations: Violation[],
): void {
  const keep = new Set(upstream);
  for (const file of filesUnder(target.directory)) {
    if (keep.has(file)) continue;
    if (options.check) {
      violations.push({
        rule: RULE,
        packageKey: `./${targetLabel(target)}`,
        message: `${target.relPath}/${file}: absent from ${target.source.from} at ${pinnedAt(target.source)}`,
      });
      continue;
    }
    rmSync(join(target.directory, file));
    written.push(`removed ${target.relPath}/${file}`);
    options.onProgress?.(`   ✗ removed ${targetLabel(target)}/${file}`);
  }
}

/** The provenance block in the published package.json, regenerated from the manifest entry. */
function writeVendoredFrom(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): void {
  const file = join(target.packageDirectory, 'package.json');
  const packageJson = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown> & {
    fhevm?: Record<string, unknown>;
  };
  const expected = {
    repository: target.source.repository,
    tag: target.source.tag,
    commit: target.source.commit,
    from: target.source.from,
    to: target.relPath.replace(/^\.\//, ''),
  };

  const current = packageJson.fhevm?.['vendoredFrom'];
  if (JSON.stringify(current) === JSON.stringify(expected)) return;

  if (options.check) {
    violations.push({
      rule: RULE,
      packageKey: `./${targetLabel(target)}`,
      message: 'package.json#fhevm.vendoredFrom does not match npm-manifest.json',
    });
    return;
  }
  packageJson.fhevm = { ...packageJson.fhevm, vendoredFrom: expected };
  writeFileSync(file, `${JSON.stringify(packageJson, null, 2)}\n`);
}

function filesUnder(directory: string, prefix = ''): readonly string[] {
  return readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap((entry) => {
    const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? filesUnder(directory, relativePath) : [relativePath];
  });
}

function solidityFilesUnder(directory: string): readonly string[] {
  return filesUnder(directory).filter((file) => file.endsWith('.sol'));
}

/** A destination's wall clock, for the progress line that closes it. */
function elapsed(startedAt: number): string {
  return `${(performance.now() - startedAt).toFixed(0)}ms`;
}

/** A pinned destination's workspace-relative path, matching how the local half labels its own. */
function targetLabel(target: PinnedVendoredTarget): string {
  return `${target.packageKey}/${target.relPath}`.replaceAll('/./', '/').replace(/^\.\//, '');
}
