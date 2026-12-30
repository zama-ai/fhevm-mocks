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
import type { Dirent } from 'node:fs';
import type { NpmManifest } from '../manifest.ts';
import type { CommonDestination, PinnedVendoredTarget } from './checks/vendored.ts';
import type { Violation } from './diagnostics.ts';
import type { Downloader, PinnedSource } from './vendored-download.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import {
  expectedVendoredContent,
  localVendoredManifest,
  pinnedVendoredTargets,
  sourceFileName,
} from './checks/vendored.ts';
import { vendoredDigest } from './vendored-digest.ts';
import { PinnedTreeDownloadError, pinnedTreeCacheRoot, withPinnedTree } from './vendored-download.ts';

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
  const sourceDirectory = join(options.workspaceRoot, manifest.source);
  if (!existsSync(sourceDirectory)) {
    throw new Error(`npm-manifest.json vendored source '${manifest.source}' does not exist`);
  }

  const written: string[] = [];
  const violations: Violation[] = [];
  let inspected = 0;

  for (const destination of manifest.destinations) {
    for (const to of destination.to) {
      const startedAt = performance.now();
      options.onProgress?.(`→ ${to} (${String(destination.files.length)} file(s), from ${manifest.source})`);
      for (const file of destination.files) {
        inspected += 1;
        const relativePath = `${to}/${file}`;
        const before = written.length;
        const problem = _syncOne({
          options,
          source: manifest.source,
          destination,
          to,
          file,
          written,
        });
        if (problem !== undefined) {
          violations.push({
            rule: RULE,
            packageKey: to,
            message: `${relativePath}: ${problem}`,
          });
          options.onProgress?.(`   ❌ ${relativePath}`);
        } else {
          options.onProgress?.(`   ${written.length > before ? '↻' : '✅'} ${relativePath}`);
        }
      }
      options.onProgress?.(`   ${_elapsed(startedAt)}`);
    }
  }

  // An empty mapping would report no differences, which reads as success. It is a manifest bug.
  if (inspected === 0) {
    throw new Error('npm-manifest.json listed no local vendored files — the run would have passed vacuously');
  }

  return {
    inspected,
    destinations: manifest.destinations.flatMap((destination: CommonDestination) => destination.to),
    written,
    notes: [],
    violations,
  };
}

type SyncOneParameters = {
  readonly options: SyncVendoredOptions;
  readonly source: string;
  readonly destination: CommonDestination;
  readonly to: string;
  readonly file: string;
  readonly written: string[];
};

/**
 * Syncs one file, returning the reason it could not be produced or left in sync, or undefined.
 */
function _syncOne(params: SyncOneParameters): string | undefined {
  const { options, source, destination, to, file, written } = params;

  const sourceName = sourceFileName(destination, file);
  const sourceFile = join(options.workspaceRoot, source, sourceName);
  const destinationDirectory = join(options.workspaceRoot, to);
  const destinationFile = join(destinationDirectory, file);

  if (!existsSync(sourceFile)) {
    return sourceName === file
      ? `listed here but absent from ${source}`
      : `renamed from ${sourceName}, which is absent from ${source}`;
  }
  if (!existsSync(destinationDirectory)) {
    return 'destination directory does not exist';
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
      : _describeDifference(actual, expectation.content, `${source}/${sourceName}`);
  }

  writeFileSync(destinationFile, expectation.content);
  written.push(`${to}/${file}`);
  return undefined;
}

/**
 * Names the first line that disagrees, so a failure points at a line rather than a file.
 */
function _describeDifference(actual: string, expected: string, sourceLabel: string): string {
  const here = actual.split('\n');
  const want = expected.split('\n');
  const at = here.findIndex((line: string, index: number) => line !== want[index]);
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
    (target: PinnedVendoredTarget) => options.only?.(target) ?? true,
  );
  const written: string[] = [];
  const notes: string[] = [];
  const violations: Violation[] = [];
  let inspected = 0;

  for (const target of targets) {
    // The digest mode answers what upstream implies, so it does not care what is on disk.
    if (options.digest === true) {
      inspected += _reportUpstreamDigest({
        target,
        violations,
        download: options.download,
        cacheRoot: options.cacheRoot,
      });
      continue;
    }
    if (!existsSync(target.directory)) {
      violations.push({
        rule: 'NR-42a',
        packageKey: `./${_targetLabel(target)}`,
        message: `destination missing`,
      });
      continue;
    }
    const startedAt = performance.now();
    options.onProgress?.(`→ ${_targetLabel(target)} (${target.source.from} at ${target.source.tag})`);

    // Checking compares the recorded digest against the copies on disk: no download, no git, no
    // upstream repository. Writing is the only path that reaches the network, and CI mode keeps a
    // digest-only pin off it.
    if (options.check) {
      inspected += _checkPinnedDigest(options, target, violations);
    } else if (_isDigestOnlyInCi(options, target)) {
      inspected += _checkDigestOnlyInCi({
        options,
        target,
        notes,
        violations,
      });
    } else {
      inspected += _syncPinnedTarget({
        options,
        target,
        written,
        notes,
        violations,
      });
    }

    options.onProgress?.(`   ${_elapsed(startedAt)}`);
  }

  return {
    inspected,
    destinations: targets.map((target: PinnedVendoredTarget) => target.relPath),
    written,
    notes,
    violations,
  };
}

/**
 * In CI mode, an entry whose only source CI cannot read is checked by digest and not downloaded at all.
 */
function _isDigestOnlyInCi(options: SyncPinnedOptions, target: PinnedVendoredTarget): boolean {
  return options.ci === true && target.source.ci === 'digest-only' && target.deployed === undefined;
}

type CheckDigestOnlyInCiParameters = {
  readonly options: SyncPinnedOptions;
  readonly target: PinnedVendoredTarget;
  readonly notes: string[];
  readonly violations: Violation[];
};

/**
 * The CI half of a digest-only pin: its copies against the recorded digest, and a note that upstream was
 * not read. The note is the point: a run that skipped a comparison must say so, or it reads as a pass.
 */
function _checkDigestOnlyInCi(params: CheckDigestOnlyInCiParameters): number {
  const { options, target, notes, violations } = params;

  const before = violations.length;
  const inspected = _checkPinnedDigest(options, target, violations);

  if (violations.length === before) {
    notes.push(
      `${_targetLabel(target)}: not compared with ${target.source.repository} at ${target.source.tag} in CI mode, ` +
        `because npm-manifest.json sets "ci": "digest-only" on it; its copies match the recorded digest. Run ` +
        `'fhevm-npm sync vendored' where gh can read that repository to compare them with upstream.`,
    );
  }

  return inspected;
}

/**
 * Where a digest goes, in the shortest form that says exactly what to type and where.
 */
export function digestInstruction(target: PinnedVendoredTarget, digest: string): string {
  return (
    `record it in npm-manifest.json, in the "source" of "${target.packageKey}" > vendored[${String(target.entryIndex)}]:\n` +
    `      "digest": "${digest}"`
  );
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
  const expected = _expectedFromSources(entry, download, cacheRoot);
  if (expected.problems.length > 0) throw new Error(expected.problems.join('; '));

  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-digest-'));
  try {
    for (const [file, content] of expected.contents) {
      mkdirSync(dirname(join(scratch, file)), { recursive: true });
      writeFileSync(join(scratch, file), content);
    }
    return vendoredDigest(scratch);
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true,
    });
  }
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
function _expectedFromSources(
  entry: PinnedEntrySources,
  download?: Downloader,
  cacheRoot?: string,
): {
  readonly contents: ReadonlyMap<string, string>;
  readonly problems: readonly string[];
} {
  const { source, deployed } = entry;
  const sourceLabel = `${source.repository} at ${source.tag ?? source.commit}`;

  let upstream: Map<string, string>;
  try {
    upstream = new Map(
      _readTree({
        source,
        only: undefined,
        download,
        cacheRoot,
      }),
    );
  } catch (error) {
    return {
      contents: new Map(),
      problems: [unreadableTreeMessage(source, error)],
    };
  }

  const problems: string[] = [];
  for (const file of source.exclude ?? []) {
    if (!upstream.has(file)) problems.push(`${file}: listed in exclude, but ${sourceLabel} has no such file`);
    upstream.delete(file);
  }
  if (upstream.size === 0) problems.push(`${source.from} holds no Solidity files`);
  if (deployed === undefined)
    return {
      contents: upstream,
      problems,
    };

  let published: ReadonlyMap<string, string>;
  try {
    published = _readDeployed(deployed, download, cacheRoot);
  } catch (error) {
    return {
      contents: new Map(),
      problems: [...problems, unreadableTreeMessage(deployed, error)],
    };
  }

  const deployedLabel = `${deployed.repository} at ${deployed.tag}`;
  const olderOf = new Map(
    (entry.deployedFromOlder ?? []).flatMap((older: DeployedFromOlder[number]) =>
      older.files.map((file: string) => [file, older] as const),
    ),
  );
  const contents = new Map(upstream);

  for (const [file, content] of published) {
    if (!upstream.has(file)) {
      problems.push(`${file}: deployed (${deployedLabel}), but ${sourceLabel} has no such file`);
      continue;
    }

    const older = olderOf.get(file);
    let reference: string | undefined;
    try {
      reference =
        older === undefined
          ? upstream.get(file)
          : _readOlderFile({
              source,
              older,
              file,
              download,
              cacheRoot,
            });
    } catch (error) {
      problems.push(
        unreadableTreeMessage(
          {
            ...source,
            commit: older?.commit ?? source.commit,
          },
          error,
        ),
      );
      continue;
    }

    if (reference !== content) {
      problems.push(
        older === undefined
          ? `${file}: the deployed copy (${deployedLabel}) differs from ${sourceLabel}; if it was deployed from ` +
              `an older release, list it in deployedFromOlder with that release`
          : `${file}: the deployed copy (${deployedLabel}) differs from ${source.repository} at ${older.tag}`,
      );
    }
    contents.set(file, content);
  }

  for (const file of olderOf.keys()) {
    if (!published.has(file)) {
      problems.push(`${file}: listed in deployedFromOlder, but ${deployedLabel} does not deploy it`);
    }
  }

  return {
    contents,
    problems,
  };
}

type ReadTreeParameters = {
  readonly source: PinnedSource;
  readonly only: ReadonlySet<string> | undefined;
  readonly download?: Downloader;
  readonly cacheRoot?: string;
};

/**
 * Every `.sol` file of a pinned tree, or only `only`, formatted, keyed by its path under `from`.
 */
function _readTree(params: ReadTreeParameters): ReadonlyMap<string, string> {
  const { source, only, download, cacheRoot } = params;

  return withPinnedTree({
    source,
    body: (tree: string) =>
      new Map(
        _solidityFilesUnder(tree)
          .filter((file: string) => only?.has(file) ?? true)
          .map((file: string) => [file, _formatSolidity(readFileSync(join(tree, file), 'utf8'))]),
      ),
    download,
    cacheRoot,
  });
}

type ReadOlderFileParameters = {
  readonly source: PinnedSource;
  readonly older: DeployedFromOlder[number];
  readonly file: string;
  readonly download?: Downloader;
  readonly cacheRoot?: string;
};

/**
 * One file of `source` at an older release, formatted; an error when that release does not hold it.
 */
function _readOlderFile(params: ReadOlderFileParameters): string {
  const { source, older, file, download, cacheRoot } = params;

  const content = _readTree({
    source: {
      ...source,
      commit: older.commit,
    },
    only: new Set([file]),
    download,
    cacheRoot,
  }).get(file);
  if (content === undefined) throw new Error(`${source.from}/${file} does not exist at ${older.tag}`);
  return content;
}

/**
 * The files a deployed tree publishes, chosen by folder (see selectDeployedFiles), formatted.
 */
function _readDeployed(
  deployed: DeployedSource,
  download?: Downloader,
  cacheRoot?: string,
): ReadonlyMap<string, string> {
  return withPinnedTree({
    source: deployed,
    body: (tree: string) =>
      new Map(
        [...selectDeployedFiles(tree, deployed.folders)].map(([file, path]: [string, string]) => [
          file,
          _formatSolidity(readFileSync(path, 'utf8')),
        ]),
      ),
    download,
    cacheRoot,
  });
}

/** One folder of the deployed tree, with the Solidity files under its `contracts` folder. */
type DeployedFolder = {
  readonly folder: string;
  readonly directory: string;
  readonly files: ReadonlySet<string>;
};

/**
 * The deployed file behind each destination file, as an absolute path.
 *
 * The tree holds one folder per deployed contract, each with the sources it was compiled with under
 * `<folder>/contracts/`, and the same file can sit in several of them at different versions. A contract's
 * own file (`<folder>.sol`) comes from its own folder: that is the source of the bytecode deployed for it.
 * Any other file comes from the first folder of the list that holds it, so the order decides which copy
 * wins. Files outside `<folder>/contracts/` (`addresses/`, `@openzeppelin/`) are not read.
 */
export function selectDeployedFiles(tree: string, folders: readonly string[]): ReadonlyMap<string, string> {
  const byFolder = folders.map((folder: string) => {
    const directory = join(tree, folder, 'contracts');
    if (!existsSync(directory)) throw new Error(`${folder}/contracts does not exist in the deployed tree`);

    return {
      folder,
      directory,
      files: new Set(_solidityFilesUnder(directory)),
    };
  });

  const selected = new Map<string, string>();
  const allFiles = [...new Set(byFolder.flatMap(({ files }: DeployedFolder) => [...files]))].sort();

  for (const file of allFiles) {
    const holders = byFolder.filter(({ files }: DeployedFolder) => files.has(file));
    const own = holders.find(({ folder }: DeployedFolder) => basename(file) === `${folder}.sol`);
    const chosen = own ?? holders[0];

    if (chosen !== undefined) selected.set(file, join(chosen.directory, file));
  }

  return selected;
}

type ReportUpstreamDigestParameters = {
  readonly target: PinnedVendoredTarget;
  readonly violations: Violation[];
  readonly download?: Downloader;
  readonly cacheRoot?: string;
};

function _reportUpstreamDigest(params: ReportUpstreamDigestParameters): number {
  const { target, violations, download, cacheRoot } = params;

  let digest: string;
  try {
    digest = upstreamEntryDigest(target, download, cacheRoot);
  } catch (error) {
    violations.push({
      rule: RULE,
      packageKey: `./${_targetLabel(target)}`,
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
  console.log(`${target.packageKey} ${target.relPath} at ${target.source.tag}${state}`);
  console.log(`      "digest": "${digest}"`);
  return 1;
}

function _checkPinnedDigest(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): number {
  let actual: string;
  try {
    actual = vendoredDigest(target.directory);
  } catch (error) {
    violations.push({
      rule: 'NR-42a',
      packageKey: `./${_targetLabel(target)}`,
      message: `${error instanceof Error ? error.message : String(error)}`,
    });
    return 0;
  }

  if (target.source.digest === undefined) {
    violations.push({
      rule: 'NR-42a',
      packageKey: `./${_targetLabel(target)}`,
      message: `no digest recorded, so the copies are unverified — ${digestInstruction(target, actual)}`,
    });
    return 1;
  }
  if (target.source.digest !== actual) {
    violations.push({
      rule: 'NR-42a',
      packageKey: `./${_targetLabel(target)}`,
      message:
        `${target.relPath}: content is ${actual}, but npm-manifest.json records ${target.source.digest}. ` +
        `The copies were edited, or the pin moved — run 'fhevm-npm sync vendored' to rewrite them from ${target.source.tag}.`,
    });
    return 1;
  }

  options.onProgress?.(`   ✅ ${_targetLabel(target)} ${actual}`);
  return 1;
}

type SyncPinnedTargetParameters = {
  readonly options: SyncPinnedOptions;
  readonly target: PinnedVendoredTarget;
  readonly written: string[];
  readonly notes: string[];
  readonly violations: Violation[];
};

function _syncPinnedTarget(params: SyncPinnedTargetParameters): number {
  const { options, target, written, notes, violations } = params;

  if (target.deployed !== undefined && options.ci === true && target.source.ci === 'digest-only') {
    return _syncDeployedOnlyInCi({
      options,
      target,
      deployed: target.deployed,
      written,
      notes,
      violations,
    });
  }

  const expected = _expectedFromSources(target, options.download, options.cacheRoot);
  if (expected.problems.length > 0) {
    for (const message of expected.problems) {
      violations.push({
        rule: RULE,
        packageKey: `./${_targetLabel(target)}`,
        message,
      });
    }
    return 0;
  }

  _writeExpected({
    options,
    target,
    contents: expected.contents,
    written,
  });
  _removeStale({
    options,
    target,
    upstream: [...expected.contents.keys()],
    written,
    violations,
  });
  _writeVendoredFrom(options, target, violations);
  _reportDigest(options, target, violations);

  return expected.contents.size;
}

type SyncDeployedOnlyInCiParameters = {
  readonly options: SyncPinnedOptions;
  readonly target: PinnedVendoredTarget;
  readonly deployed: DeployedSource;
  readonly written: string[];
  readonly notes: string[];
  readonly violations: Violation[];
};

/**
 * The CI half of an entry whose `source` CI cannot read: the copies of the files the deployed tree
 * publishes are compared with it, and everything else rests on the digest. The note names what was not
 * checked, because a run that skipped a comparison must say so, or it reads as a pass.
 */
function _syncDeployedOnlyInCi(params: SyncDeployedOnlyInCiParameters): number {
  const { options, target, deployed, written, notes, violations } = params;

  let published: ReadonlyMap<string, string>;
  try {
    published = _readDeployed(deployed, options.download, options.cacheRoot);
  } catch (error) {
    violations.push({
      rule: RULE,
      packageKey: `./${_targetLabel(target)}`,
      message: unreadableTreeMessage(deployed, error),
    });
    return 0;
  }

  _writeExpected({
    options,
    target,
    contents: published,
    written,
  });
  _writeVendoredFrom(options, target, violations);

  const before = violations.length;
  _reportDigest(options, target, violations);
  if (violations.length === before) {
    notes.push(
      `${_targetLabel(target)}: compared with ${deployed.repository} at ${deployed.tag}, but not with ` +
        `${target.source.repository} at ${target.source.tag} in CI mode, because npm-manifest.json sets "ci": ` +
        `"digest-only" on its source: the file list, the files the deployed tree does not hold, and the release ` +
        `each deployed file comes from are not checked; the copies match the recorded digest. Run 'fhevm-npm ` +
        `sync vendored' where gh can read that repository to check them.`,
    );
  }

  return published.size;
}

type WriteExpectedParameters = {
  readonly options: SyncPinnedOptions;
  readonly target: PinnedVendoredTarget;
  readonly contents: ReadonlyMap<string, string>;
  readonly written: string[];
};

/**
 * Writes each file whose copy differs from the expected content, and records it.
 */
function _writeExpected(params: WriteExpectedParameters): void {
  const { options, target, contents, written } = params;

  for (const [file, content] of contents) {
    const destinationFile = join(target.directory, file);
    if (existsSync(destinationFile) && readFileSync(destinationFile, 'utf8') === content) {
      options.onProgress?.(`   ✅ ${_targetLabel(target)}/${file}`);
      continue;
    }
    mkdirSync(dirname(destinationFile), { recursive: true });
    writeFileSync(destinationFile, content);
    written.push(`${target.relPath}/${file}`);
    options.onProgress?.(`   ↻ ${_targetLabel(target)}/${file}`);
  }
}

/**
 * Why a pinned tree could not be read. A failed download is reported as it is: it never reached the
 * cache, so a hint about the cache would send the reader the wrong way.
 */
export function unreadableTreeMessage(source: PinnedSource, error: unknown): string {
  const reason = `unable to read ${source.repository} at ${source.commit}: ${
    error instanceof Error ? error.message : String(error)
  }`;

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
 * The digest of what was just written, and where to put it. Never written for you: npm-manifest.json is
 * hand-edited and reviewed, so a value that gates every build should arrive through a diff you read.
 */
function _reportDigest(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): void {
  const digest = vendoredDigest(target.directory);
  if (target.source.digest === digest) {
    options.onProgress?.(`   ✅ ${_targetLabel(target)} ${digest}`);
    return;
  }
  violations.push({
    rule: 'NR-42a',
    packageKey: `./${_targetLabel(target)}`,
    message:
      `${target.relPath}: ${target.source.digest === undefined ? 'no digest recorded' : `recorded digest is ${target.source.digest}`}, ` +
      `content is ${digest} — ${digestInstruction(target, digest)}`,
  });
}

function _formatSolidity(source: string): string {
  return execFileSync('forge', ['fmt', '--raw', '-'], {
    encoding: 'utf8',
    input: source,
  });
}

type RemoveStaleParameters = {
  readonly options: SyncPinnedOptions;
  readonly target: PinnedVendoredTarget;
  readonly upstream: readonly string[];
  readonly written: string[];
  readonly violations: Violation[];
};

/**
 * Files the destination still holds that the pinned tree no longer has. A bump must prune them.
 */
function _removeStale(params: RemoveStaleParameters): void {
  const { options, target, upstream, written, violations } = params;

  const keep = new Set(upstream);
  for (const file of _solidityFilesUnder(target.directory)) {
    if (keep.has(file)) continue;
    if (options.check) {
      violations.push({
        rule: RULE,
        packageKey: `./${_targetLabel(target)}`,
        message: `${target.relPath}/${file}: absent from ${target.source.from} at ${target.source.tag}`,
      });
      continue;
    }
    rmSync(join(target.directory, file));
    written.push(`removed ${target.relPath}/${file}`);
    options.onProgress?.(`   ✗ removed ${_targetLabel(target)}/${file}`);
  }
}

/**
 * The provenance block in the published package.json, regenerated from the manifest entry.
 */
function _writeVendoredFrom(options: SyncPinnedOptions, target: PinnedVendoredTarget, violations: Violation[]): void {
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
      packageKey: `./${_targetLabel(target)}`,
      message: 'package.json#fhevm.vendoredFrom does not match npm-manifest.json',
    });
    return;
  }
  packageJson.fhevm = {
    ...packageJson.fhevm,
    vendoredFrom: expected,
  };
  writeFileSync(file, `${JSON.stringify(packageJson, null, 2)}\n`);
}

function _solidityFilesUnder(directory: string, prefix = ''): readonly string[] {
  return readdirSync(join(directory, prefix), { withFileTypes: true }).flatMap((entry: Dirent<string>) => {
    const relativePath = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return _solidityFilesUnder(directory, relativePath);
    return entry.name.endsWith('.sol') ? [relativePath] : [];
  });
}

/**
 * A destination's wall clock, for the progress line that closes it.
 */
function _elapsed(startedAt: number): string {
  return `${(performance.now() - startedAt).toFixed(0)}ms`;
}

/**
 * A pinned destination's workspace-relative path, matching how the local half labels its own.
 */
function _targetLabel(target: PinnedVendoredTarget): string {
  return `${target.packageKey}/${target.relPath}`.replaceAll('/./', '/').replace(/^\.\//, '');
}
