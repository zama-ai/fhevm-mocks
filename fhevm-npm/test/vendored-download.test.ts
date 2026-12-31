import type { CurlRunner, Downloader, GhRunner } from '../base/vendored-download.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  PinnedTreeDownloadError,
  anonymousThenGhDownloader,
  archiveUrl,
  downloadPinnedTree,
  ghDownloader,
  withPinnedTree,
} from '../base/vendored-download.ts';
import { defined } from '../base/defined.ts';

const source = {
  repository: 'https://github.com/zama-ai/fhevm',
  commit: 'ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519',
  from: 'host-contracts/contracts',
};

/**
 * A downloader serving a tarball shaped like GitHub's: one `<repo>-<commit>` root wrapping the tree.
 * Nothing in these tests reaches the network.
 */
function _servingArchive(files: Readonly<Record<string, string>>, rootName = `fhevm-${source.commit}`): Downloader {
  const staging = mkdtempSync(join(tmpdir(), 'fhevm-npm-archive-'));
  for (const [path, content] of Object.entries(files)) {
    const file = join(staging, rootName, path);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, content);
  }
  const archive = join(staging, 'prepared.tar.gz');
  execFileSync('tar', ['-czf', archive, '-C', staging, rootName]);
  return (_url: string, destination: string) => {
    copyFileSync(archive, destination);
  };
}

test('the archive URL is the GitHub API tarball at the exact commit, which serves a private repository', () => {
  assert.equal(
    archiveUrl(source),
    'https://api.github.com/repos/zama-ai/fhevm/tarball/ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519',
  );
  assert.equal(
    archiveUrl({
      ...source,
      repository: 'https://github.com/zama-ai/fhevm.git',
    }),
    archiveUrl(source),
  );
  assert.equal(
    archiveUrl({
      ...source,
      repository: 'https://github.com/zama-ai/fhevm/',
    }),
    archiveUrl(source),
  );
});

test('the default downloader asks the authenticated GitHub CLI for the archive and writes it to the destination', () => {
  const calls: Array<{
    readonly args: readonly string[];
    readonly output: string;
  }> = [];
  const run: GhRunner = (args: readonly string[], output: string) => {
    calls.push({
      args,
      output,
    });
  };

  ghDownloader(run)(archiveUrl(source), '/scratch/source.tar.gz');

  assert.deepEqual(calls, [
    {
      args: ['api', 'https://api.github.com/repos/zama-ai/fhevm/tarball/ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519'],
      output: '/scratch/source.tar.gz',
    },
  ]);
});

test('a failed download is a PinnedTreeDownloadError that says which token can read the source, with the error of gh', () => {
  const run: GhRunner = () => {
    throw new Error('gh: HTTP 404');
  };

  assert.throws(
    () => {
      ghDownloader(run)(archiveUrl(source), '/scratch/source.tar.gz');
    },
    (error: unknown) => {
      assert.ok(error instanceof PinnedTreeDownloadError);
      assert.equal(
        error.message,
        "cannot download 'https://api.github.com/repos/zama-ai/fhevm/tarball/ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519' " +
          'with the GitHub CLI. A private repository needs an authenticated gh: run `gh auth status` locally; in CI, ' +
          "set GH_TOKEN to a token that can read that repository (a workflow's own github.token cannot read another " +
          'private repository). Error of gh: gh: HTTP 404',
      );
      return true;
    },
  );
});

test('the default downloader reads a public repository anonymously first, so CI needs no token for it', () => {
  const curlCalls: Array<{
    readonly url: string;
    readonly output: string;
  }> = [];
  const ghCalls: Array<readonly string[]> = [];
  const curl: CurlRunner = (url: string, output: string) => {
    curlCalls.push({
      url,
      output,
    });
  };
  const gh: GhRunner = (args: readonly string[]) => {
    ghCalls.push(args);
  };

  anonymousThenGhDownloader(curl, gh)(archiveUrl(source), '/scratch/source.tar.gz');

  assert.deepEqual(curlCalls, [
    {
      url: 'https://codeload.github.com/zama-ai/fhevm/tar.gz/ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519',
      output: '/scratch/source.tar.gz',
    },
  ]);
  assert.deepEqual(ghCalls, []);
});

test('the default downloader falls back to the authenticated GitHub CLI when the anonymous download fails', () => {
  const ghCalls: Array<readonly string[]> = [];
  const curl: CurlRunner = () => {
    throw new Error('curl: (22) The requested URL returned error: 404');
  };
  const gh: GhRunner = (args: readonly string[]) => {
    ghCalls.push(args);
  };

  anonymousThenGhDownloader(curl, gh)(archiveUrl(source), '/scratch/source.tar.gz');

  assert.deepEqual(ghCalls, [
    ['api', 'https://api.github.com/repos/zama-ai/fhevm/tarball/ac18e49ea85dd3c26788fc66f9ac0ea7cfe48519'],
  ]);
});

test('a non-github source is refused, because only that host can be downloaded without git', () => {
  assert.throws(
    () =>
      archiveUrl({
        ...source,
        repository: 'https://gitlab.com/zama-ai/fhevm',
      }),
    /only github\.com sources/,
  );
});

test('the requested subtree is extracted, and only it', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-dl-'));
  try {
    const tree = downloadPinnedTree(
      source,
      scratch,
      _servingArchive({
        'host-contracts/contracts/ACL.sol': 'acl',
        'host-contracts/contracts/shared/Constants.sol': 'constants',
        'host-contracts/README.md': 'not part of the subtree',
      }),
    );
    assert.deepEqual(readdirSync(tree).sort(), ['ACL.sol', 'shared']);
    assert.equal(readFileSync(join(tree, 'ACL.sol'), 'utf8'), 'acl');
    assert.equal(readFileSync(join(tree, 'shared', 'Constants.sol'), 'utf8'), 'constants');
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true,
    });
  }
});

test('a subtree the archive does not contain is reported against the pin that named it', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-dl-'));
  try {
    assert.throws(
      () => downloadPinnedTree(source, scratch, _servingArchive({ 'somewhere/else/A.sol': 'x' })),
      /host-contracts\/contracts does not exist in https:\/\/github\.com\/zama-ai\/fhevm at ac18e49/,
    );
  } finally {
    rmSync(scratch, {
      recursive: true,
      force: true,
    });
  }
});

test('withPinnedTree downloads a commit once and serves every later call from the cache', () => {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-cache-'));
  try {
    let downloads = 0;
    const counting: Downloader = (url: string, destination: string) => {
      downloads += 1;
      _servingArchive({
        'host-contracts/contracts/A.sol': 'x',
        'library-solidity/config/ZamaConfig.sol': 'config',
      })(url, destination);
    };

    const first = withPinnedTree({
      source,
      body: (tree: string) => tree,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 1);
    assert.equal(existsSync(first), true, 'the cached tree must outlive the call');
    assert.equal(readFileSync(join(first, 'A.sol'), 'utf8'), 'x');

    // Same commit, another subtree: the entry the config vendoring adds costs nothing extra.
    const config = withPinnedTree({
      source: {
        ...source,
        from: 'library-solidity/config',
      },
      body: (tree: string) => tree,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 1, 'a second subtree of a cached commit was downloaded again');
    assert.equal(readFileSync(join(config, 'ZamaConfig.sol'), 'utf8'), 'config');

    // A different commit is a different slot.
    withPinnedTree({
      source: {
        ...source,
        commit: 'b'.repeat(40),
      },
      body: () => undefined,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 2);

    // Only the extracted tree is kept: the 40 MB archive is not.
    const slots = readdirSync(cacheRoot).sort();
    assert.deepEqual(slots, [`zama-ai-fhevm-${source.commit}`, `zama-ai-fhevm-${'b'.repeat(40)}`]);
    assert.deepEqual(readdirSync(join(cacheRoot, defined(slots[0]))).sort(), ['extracted', 'file-count']);
  } finally {
    rmSync(cacheRoot, {
      recursive: true,
      force: true,
    });
  }
});

/**
 * Deletes every file under the directory and keeps the directories, as macOS does in its temp directory.
 */
function _deleteFilesAndKeepDirectories(directory: string): void {
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isDirectory()) rmSync(join(entry.parentPath, entry.name));
  }
}

test('withPinnedTree downloads a commit again when its slot lost files and kept its directories', () => {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-cache-'));
  try {
    let downloads = 0;
    const counting: Downloader = (url: string, destination: string) => {
      downloads += 1;
      _servingArchive({
        'host-contracts/contracts/A.sol': 'x',
        'host-contracts/contracts/shared/B.sol': 'y',
        'library-solidity/config/ZamaConfig.sol': 'config',
      })(url, destination);
    };
    const slot = join(cacheRoot, `zama-ai-fhevm-${source.commit}`);

    const first = withPinnedTree({
      source,
      body: (tree: string) => tree,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 1);

    // Every file of the slot is gone, its count included.
    _deleteFilesAndKeepDirectories(slot);
    assert.equal(existsSync(join(first, 'shared')), true, 'the directories of the slot are kept');

    const emptied = withPinnedTree({
      source,
      body: (tree: string) => tree,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 2, 'an emptied slot was served from the cache');
    assert.equal(readFileSync(join(emptied, 'A.sol'), 'utf8'), 'x');

    // One file is gone, in a subtree that this call does not read.
    rmSync(join(slot, 'extracted', `fhevm-${source.commit}`, 'library-solidity', 'config', 'ZamaConfig.sol'));

    const partial = withPinnedTree({
      source,
      body: (tree: string) => tree,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 3, 'a slot that lost one file was served from the cache');
    assert.equal(readFileSync(join(partial, 'shared', 'B.sol'), 'utf8'), 'y');

    // A slot that an older version wrote has no count: it is downloaded once more, then kept.
    rmSync(join(slot, 'file-count'));
    withPinnedTree({
      source,
      body: () => undefined,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 4, 'a slot with no count was served from the cache');

    withPinnedTree({
      source,
      body: () => undefined,
      download: counting,
      cacheRoot,
    });
    assert.equal(downloads, 4, 'a complete slot was downloaded again');
  } finally {
    rmSync(cacheRoot, {
      recursive: true,
      force: true,
    });
  }
});

test('a failed download leaves no cache slot behind, so the next run retries', () => {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-cache-'));
  try {
    assert.throws(() => {
      withPinnedTree({
        source,
        body: () => undefined,
        download: () => {
          throw new Error('network down');
        },
        cacheRoot,
      });
    }, /network down/);
    assert.deepEqual(readdirSync(cacheRoot), [], 'a partial slot survived the failure');

    // A body that throws does not poison the cache either: the commit stays available.
    assert.throws(() =>
      withPinnedTree({
        source,
        body: () => {
          throw new Error('body failed');
        },
        download: _servingArchive({ 'host-contracts/contracts/A.sol': 'x' }),
        cacheRoot,
      }),
    );
    assert.deepEqual(readdirSync(cacheRoot), [`zama-ai-fhevm-${source.commit}`]);
  } finally {
    rmSync(cacheRoot, {
      recursive: true,
      force: true,
    });
  }
});

test('a cached commit that lacks the requested subtree is reported against the pin that named it', () => {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-cache-'));
  try {
    withPinnedTree({
      source,
      body: () => undefined,
      download: _servingArchive({ 'host-contracts/contracts/A.sol': 'x' }),
      cacheRoot,
    });
    assert.throws(() => {
      withPinnedTree({
        source: {
          ...source,
          from: 'library-solidity/config',
        },
        body: () => undefined,
        download: () => {
          throw new Error('must not download: the commit is cached');
        },
        cacheRoot,
      });
    }, /library-solidity\/config does not exist in https:\/\/github\.com\/zama-ai\/fhevm at ac18e49/);
  } finally {
    rmSync(cacheRoot, {
      recursive: true,
      force: true,
    });
  }
});
