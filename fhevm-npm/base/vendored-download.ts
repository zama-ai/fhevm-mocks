import type { Dirent } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * The pinned upstream tree, fetched as an archive from the GitHub API.
 *
 * Deliberately not git: the enclosing repository is not the upstream one anywhere except this workspace,
 * so `git cat-file` only ever worked here by coincidence. Nothing is written to any `.git`, and no
 * repository has to be present at all.
 */
export type PinnedSource = {
  readonly repository: string;
  readonly commit: string;
  readonly from: string;
};

export type Downloader = (url: string, destination: string) => void;

/** Runs `gh` with these arguments and writes its standard output to the file `output`. */
export type GhRunner = (args: readonly string[], output: string) => void;

/**
 * The archive could not be downloaded. Kept apart from every other failure to read a pinned tree, because
 * its cause is the network or the credentials, never the cache: a caller must not suggest clearing it.
 */
export class PinnedTreeDownloadError extends Error {
  override readonly name = 'PinnedTreeDownloadError';
}

/**
 * Downloads through the GitHub CLI, which sends the credentials of `gh auth login` locally and of `GH_TOKEN`
 * in CI. An anonymous download no longer works: the upstream `zama-ai/fhevm` is a private repository, and
 * GitHub answers 404 to every anonymous request for it.
 */
export function ghDownloader(run: GhRunner = _runGh): Downloader {
  return (url: string, destination: string) => {
    try {
      run(['api', url], destination);
    } catch (error) {
      // gh's own advice in a workflow is `GH_TOKEN: ${{ github.token }}`, which only reads the workflow's
      // repository. Say which token works, so that advice is not followed for another private repository.
      throw new PinnedTreeDownloadError(
        `cannot download '${url}' with the GitHub CLI. A private repository needs an authenticated gh: ` +
          `run \`gh auth status\` locally; in CI, set GH_TOKEN to a token that can read that repository ` +
          `(a workflow's own github.token cannot read another private repository). Error of gh: ${_errorText(error)}`,
      );
    }
  };
}

/** Downloads a URL anonymously into the file `output`, and throws when the server answers an error. */
export type CurlRunner = (url: string, output: string) => void;

/**
 * Reads a public repository anonymously from codeload, and falls back to the GitHub CLI when that fails.
 * The order matters in CI: there, `gh` refuses to run at all without a GH_TOKEN, even for a public
 * repository, while codeload serves a public one to anybody. A private repository answers 404 to the
 * anonymous request, and `gh` then reads it with the caller's credentials.
 */
export function anonymousThenGhDownloader(curl: CurlRunner = _runCurl, gh: GhRunner = _runGh): Downloader {
  const authenticated = ghDownloader(gh);

  return (url: string, destination: string) => {
    try {
      curl(_codeloadUrl(url), destination);
    } catch {
      authenticated(url, destination);
    }
  };
}

const defaultDownloader: Downloader = anonymousThenGhDownloader();

/**
 * The anonymous codeload URL of the archive the GitHub API URL names.
 */
function _codeloadUrl(apiUrl: string): string {
  const match = /^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)\/tarball\/([0-9a-f]{40})$/.exec(apiUrl);
  if (match === null) throw new Error(`not a GitHub API archive URL: ${apiUrl}`);

  const [, owner = '', name = '', commit = ''] = match;
  return `https://codeload.github.com/${owner}/${name}/tar.gz/${commit}`;
}

/**
 * Downloads the commit as an archive and returns the directory holding `source.from`. The caller owns
 * the returned path's parent and must remove it; `withPinnedTree` keeps one per commit instead.
 */
export function downloadPinnedTree(
  source: PinnedSource,
  into: string,
  download: Downloader = defaultDownloader,
): string {
  const archive = join(into, 'source.tar.gz');
  download(archiveUrl(source), archive);

  const extracted = join(into, EXTRACTED_NAME);
  mkdirSync(extracted, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', extracted], { stdio: ['ignore', 'ignore', 'pipe'] });
  // The archive has done its job; only the tree is worth keeping when `into` is the cache.
  rmSync(archive, { force: true });

  return _subtreeOf(extracted, source);
}

/**
 * Where extracted commits are kept between runs. One directory per repository and commit.
 */
export function pinnedTreeCacheRoot(): string {
  return join(tmpdir(), 'fhevm-npm-vendored-cache');
}

export type WithPinnedTreeParameters<T> = {
  readonly source: PinnedSource;
  readonly body: (tree: string) => T;
  readonly download?: Downloader;
  readonly cacheRoot?: string | undefined;
};

/**
 * Runs the body with the pinned tree extracted. The extraction is keyed by repository and commit and
 * kept under `cacheRoot`, so a second entry at the same commit — or a second run — costs no download.
 *
 * A commit is immutable, which is what makes the cache safe to keep. The tool never writes half a slot:
 * extraction happens in a scratch directory that is renamed into place only once it is complete.
 *
 * A slot can still lose files after it was written. The cache is in the system temp directory, and
 * macOS deletes the files there that nothing read for three days, and keeps their directories. So each
 * slot records how many files it holds, and a slot whose files no longer match that number is
 * downloaded again.
 */
export function withPinnedTree<T>(params: WithPinnedTreeParameters<T>): T {
  const { source, body, download = defaultDownloader, cacheRoot } = params;

  return body(cachedPinnedTree(source, cacheRoot ?? pinnedTreeCacheRoot(), download));
}

/**
 * The directory holding `source.from` at `source.commit`, downloading once per commit into `cacheRoot`.
 */
export function cachedPinnedTree(
  source: PinnedSource,
  cacheRoot: string,
  download: Downloader = defaultDownloader,
): string {
  const slot = join(cacheRoot, _cacheKey(source));
  const extracted = join(slot, EXTRACTED_NAME);

  if (_slotIsComplete(slot)) return _subtreeOf(extracted, source);

  // A slot that lost files, or that an older version wrote without its count, is of no use.
  rmSync(slot, {
    recursive: true,
    force: true,
  });
  mkdirSync(cacheRoot, { recursive: true });

  const staging = mkdtempSync(join(cacheRoot, `${_cacheKey(source)}.partial-`));

  try {
    downloadPinnedTree(source, staging, download);
    writeFileSync(join(staging, FILE_COUNT_NAME), `${String(_countFiles(join(staging, EXTRACTED_NAME)))}\n`);

    try {
      renameSync(staging, slot);
    } catch (error) {
      // Another run filled the slot first. Its copy is the same commit, so use it and drop ours.
      if (!_slotIsComplete(slot)) throw error;
    }
  } finally {
    rmSync(staging, {
      recursive: true,
      force: true,
    });
  }

  return _subtreeOf(extracted, source);
}

/** The directory of a slot that holds the extracted archive. */
const EXTRACTED_NAME = 'extracted';

/** The file of a slot that records how many files the extracted archive held when it was written. */
const FILE_COUNT_NAME = 'file-count';

/**
 * True when the slot still holds every file that its archive had.
 */
function _slotIsComplete(slot: string): boolean {
  const extracted = join(slot, EXTRACTED_NAME);
  const countFile = join(slot, FILE_COUNT_NAME);

  if (!existsSync(extracted) || !existsSync(countFile)) return false;

  const recorded = readFileSync(countFile, 'utf8').trim();

  return /^\d+$/.test(recorded) && Number(recorded) === _countFiles(extracted);
}

/**
 * How many entries under the directory are not directories.
 */
function _countFiles(directory: string): number {
  const entries = readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  });

  return entries.filter((entry: Dirent) => !entry.isDirectory()).length;
}

/**
 * The GitHub API archive of the commit. Unlike codeload, it answers an authenticated request for a private repository.
 */
export function archiveUrl(source: PinnedSource): string {
  const { owner, name } = _githubRepository(source);
  return `https://api.github.com/repos/${owner}/${name}/tarball/${source.commit}`;
}

/**
 * `<owner>-<repo>-<commit>`: unique per pinned commit, and readable when the cache is listed.
 */
function _cacheKey(source: PinnedSource): string {
  const { owner, name } = _githubRepository(source);
  return `${owner}-${name}-${source.commit}`;
}

function _githubRepository(source: PinnedSource): {
  readonly owner: string;
  readonly name: string;
} {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(source.repository);
  if (match === null) {
    throw new Error(`only github.com sources can be downloaded without git; got ${source.repository}`);
  }
  const [, owner = '', name = ''] = match;
  return {
    owner,
    name,
  };
}

/**
 * `source.from` inside an extracted archive, or an error naming the pin that asked for it.
 */
function _subtreeOf(extracted: string, source: PinnedSource): string {
  // GitHub wraps the tree in one `<repo>-<commit>` directory whose name is not worth predicting.
  const roots = readdirSync(extracted, { withFileTypes: true }).filter((entry: Dirent) => entry.isDirectory());
  const root = roots[0];
  if (roots.length !== 1 || root === undefined) {
    throw new Error(`archive of ${source.repository} at ${source.commit} has ${String(roots.length)} root directories`);
  }

  const tree = join(extracted, root.name, source.from);
  if (!existsSync(tree)) {
    throw new Error(`${source.from} does not exist in ${source.repository} at ${source.commit}`);
  }
  return tree;
}

function _runCurl(url: string, output: string): void {
  // `--fail` so an HTML error page is never mistaken for an archive, `--location` for codeload's redirect.
  execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--output', output, url], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
}

function _runGh(args: readonly string[], output: string): void {
  // The archive goes straight to the file: it is tens of megabytes, too large to hold in a buffer.
  // `gh api` exits non-zero on an HTTP error, so an error body is never mistaken for an archive.
  const file = openSync(output, 'w');

  try {
    execFileSync('gh', [...args], { stdio: ['ignore', file, 'pipe'] });
  } finally {
    closeSync(file);
  }
}

/**
 * What gh printed on its standard error, or the message of the error when it printed nothing.
 */
function _errorText(error: unknown): string {
  const stderr = (error as { readonly stderr?: unknown }).stderr;
  const printed = stderr instanceof Buffer ? stderr.toString('utf8').trim() : '';

  if (printed.length > 0) return printed;

  return error instanceof Error ? error.message : String(error);
}
