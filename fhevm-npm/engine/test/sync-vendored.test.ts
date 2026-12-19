import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { syncPinnedVendored, syncVendored, unreadableTreeMessage, upstreamEntryDigest } from '../base/sync-vendored.ts';
import { syncVendoredCommand } from '../commands/sync-vendored.ts';
import { vendoredDigest } from '../base/vendored-digest.ts';
import { type Downloader, PinnedTreeDownloadError, pinnedTreeCacheRoot } from '../base/vendored-download.ts';
import { parseTestNpmManifest } from './helpers.ts';

const source = {
  repository: 'https://github.com/zama-ai/fhevm',
  commit: '4322b501d2a24373a2bf2849d4e2d425541cf45e',
  from: 'host-contracts/contracts',
};

test('a failed download is reported as it is, with no hint about the cache it never reached', () => {
  const message = unreadableTreeMessage(source, new PinnedTreeDownloadError('cannot download it'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: cannot download it',
  );
});

test('any other failure to read the tree names the download cache, which a pruned temp directory can empty', () => {
  const message = unreadableTreeMessage(source, new Error('host-contracts/contracts does not exist'));

  assert.equal(
    message,
    'unable to read https://github.com/zama-ai/fhevm at 4322b501d2a24373a2bf2849d4e2d425541cf45e: ' +
      'host-contracts/contracts does not exist. If this looks like the pinned tree is empty, the download cache ' +
      `was probably pruned: delete ${pinnedTreeCacheRoot()} and run again.`,
  );
});

////////////////////////////////////////////////////////////////////////////////
// CI mode
////////////////////////////////////////////////////////////////////////////////

const ZAMA_CONFIG = 'pragma solidity ^0.8.24;\nlibrary ZamaConfig {}\n';

/** A downloader that records each call and fails it, as an unreachable private repository does. */
function unreachable(calls: string[]): Downloader {
  return (url) => {
    calls.push(url);
    throw new PinnedTreeDownloadError(`cannot download '${url}'`);
  };
}

/**
 * A workspace with one dev package pinning `./internal/zama-config`. The copy on disk is what the
 * recorded digest says, unless `edited` is set.
 */
function workspace(input: { readonly ci?: 'digest-only'; readonly edited?: boolean; readonly tagless?: boolean }): {
  readonly root: string;
  readonly sync: (options: {
    readonly ci: boolean;
    readonly download: Downloader;
    readonly check?: boolean;
  }) => ReturnType<typeof syncPinnedVendored>;
} {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-vendored-'));
  const copy = join(root, 'gen', 'internal', 'zama-config');

  mkdirSync(copy, { recursive: true });
  mkdirSync(join(root, 'gen', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');
  writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
  writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
  writeFileSync(join(copy, 'ZamaConfig.sol'), ZAMA_CONFIG);

  const digest = vendoredDigest(copy);

  if (input.edited === true) writeFileSync(join(copy, 'ZamaConfig.sol'), `${ZAMA_CONFIG}// edited\n`);

  const manifest = parseTestNpmManifest({
    packageJson: { published: { required: ['name'], excluded: ['private'] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './gen': {
        kind: 'dev',
        name: 'gen-dev',
        private: true,
        member: true,
        publishedRelPath: './gen/pkg',
        vendored: [
          {
            relPath: './internal/zama-config',
            source: {
              repository: 'https://github.com/zama-ai/fhevm',
              ...(input.tagless === true ? {} : { tag: 'v0.14.7' }),
              commit: source.commit,
              from: 'library-solidity/config',
              digest,
              ...(input.ci === undefined ? {} : { ci: input.ci }),
            },
            reason: 'source-commit',
          },
        ],
      },
      './gen/pkg': { kind: 'published', name: 'gen', member: false },
    },
  });

  return {
    root,
    sync: ({ ci, download, check }) =>
      syncPinnedVendored({
        workspaceRoot: root,
        manifest,
        check: check ?? false,
        ci,
        download,
        cacheRoot: join(root, '.cache'),
      }),
  };
}

test('in CI mode, a digest-only pin is not downloaded: its copies are checked against the recorded digest, and a note says so', () => {
  const { root, sync } = workspace({ ci: 'digest-only' });
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.deepEqual(calls, []);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.written, []);
    assert.deepEqual(result.notes, [
      'gen/internal/zama-config: not compared with https://github.com/zama-ai/fhevm at v0.14.7 in CI mode, ' +
        'because npm-manifest.json sets "ci": "digest-only" on it. Its copies match the recorded digest ' +
        '(VENDR-02.2); VENDR-03.1 to VENDR-03.4 are not decided. Run ' +
        "'fhevm-npm sync vendored' where gh can read that repository to decide VENDR-03.1 to VENDR-03.3.",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a pin without tag is named by its commit in the CI note and in the digest finding (VENDD-03)', () => {
  const note = workspace({ ci: 'digest-only', tagless: true });
  try {
    const result = note.sync({ ci: true, download: unreachable([]) });
    assert.match(
      result.notes[0] ?? '',
      new RegExp(`not compared with https://github\\.com/zama-ai/fhevm at ${source.commit} in CI`),
    );
    assert.doesNotMatch(result.notes.join('\n'), /undefined/);
  } finally {
    rmSync(note.root, { recursive: true, force: true });
  }

  const edited = workspace({ ci: 'digest-only', edited: true, tagless: true });
  try {
    const result = edited.sync({ ci: true, download: unreachable([]) });
    assert.equal(result.violations.length, 1);
    assert.doesNotMatch(result.violations[0]?.message ?? '', /undefined/);
    assert.match(result.violations[0]?.message ?? '', new RegExp(`from ${source.commit}\\.`));
  } finally {
    rmSync(edited.root, { recursive: true, force: true });
  }
});

test('in CI mode, a digest-only pin whose copies were edited still fails, on the digest', () => {
  const { root, sync } = workspace({ ci: 'digest-only', edited: true });
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.deepEqual(calls, []);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.equal(result.violations[0]?.rule, 'NR-42a');
    assert.match(
      result.violations[0]?.message ?? '',
      /^\.\/internal\/zama-config: content is sha256-.*, but npm-manifest\.json records sha256-/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('outside CI mode, a digest-only pin is downloaded and compared with upstream as usual', () => {
  const { root, sync } = workspace({ ci: 'digest-only' });
  try {
    const calls: string[] = [];
    const result = sync({ ci: false, download: unreachable(calls) });

    assert.equal(calls.length, 1);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /^unable to read https:\/\/github\.com\/zama-ai\/fhevm/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('in CI mode, a pin without "ci": "digest-only" is still downloaded, so it fails where upstream is unreachable', () => {
  const { root, sync } = workspace({});
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: unreachable(calls) });

    assert.equal(calls.length, 1);
    assert.deepEqual(result.notes, []);
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /^unable to read https:\/\/github\.com\/zama-ai\/fhevm/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

////////////////////////////////////////////////////////////////////////////////
// Two sources of truth: upstream for the structure, the deployed tree for the content
////////////////////////////////////////////////////////////////////////////////

const UPSTREAM_COMMIT = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OLDER_COMMIT = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const DEPLOYED_COMMIT = 'cccccccccccccccccccccccccccccccccccccccc';
const HOST_CONTRACTS = 'contracts/mainnet/ethereum/host-contracts';
const UPSTREAM_FROM = 'host-contracts/contracts';

const ACL_NEW = 'pragma solidity ^0.8.24;\ncontract ACL { uint256 newer; }\n';
const ACL_OLD = 'pragma solidity ^0.8.24;\ncontract ACL { uint256 older; }\n';
const IV_DEPLOYED = 'pragma solidity ^0.8.24;\ncontract InputVerifier { uint256 deployed; }\n';
const IV_RENAMED = 'pragma solidity ^0.8.24;\ncontract InputVerifier { uint256 renamedSince; }\n';
const IV_OLDER_COPY = 'pragma solidity ^0.8.24;\ncontract InputVerifier { uint256 olderCopy; }\n';
const SHARED_NEW = 'pragma solidity ^0.8.24;\nlibrary Shared { uint256 constant NEWER = 2; }\n';
const SHARED_OLD = 'pragma solidity ^0.8.24;\nlibrary Shared { uint256 constant OLDER = 1; }\n';
const PROXY = 'pragma solidity ^0.8.24;\ncontract EmptyUUPSProxy { uint256 empty; }\n';
const BRIDGE = 'pragma solidity ^0.8.24;\ncontract Bridge { uint256 bridged; }\n';

/** Upstream at the pinned release: the structure, and a newer text of InputVerifier than the deployed one. */
const UPSTREAM_TREE: Readonly<Record<string, string>> = {
  [`${UPSTREAM_FROM}/ACL.sol`]: ACL_NEW,
  [`${UPSTREAM_FROM}/InputVerifier.sol`]: IV_RENAMED,
  [`${UPSTREAM_FROM}/shared/Shared.sol`]: SHARED_NEW,
  [`${UPSTREAM_FROM}/emptyProxy/EmptyUUPSProxy.sol`]: PROXY,
  [`${UPSTREAM_FROM}/bridge/Bridge.sol`]: BRIDGE,
};

/** Upstream at the older release the deployed InputVerifier was compiled from. */
const OLDER_TREE: Readonly<Record<string, string>> = {
  [`${UPSTREAM_FROM}/InputVerifier.sol`]: IV_DEPLOYED,
};

/** The deployed tree: each contract folder carries the copies it was compiled with, some of them older. */
const DEPLOYED_TREE: Readonly<Record<string, string>> = {
  [`${HOST_CONTRACTS}/ACL/contracts/ACL.sol`]: ACL_NEW,
  [`${HOST_CONTRACTS}/ACL/contracts/shared/Shared.sol`]: SHARED_NEW,
  [`${HOST_CONTRACTS}/ACL/contracts/InputVerifier.sol`]: IV_OLDER_COPY,
  [`${HOST_CONTRACTS}/ACL/addresses/FHEVMHostAddresses.sol`]: 'pragma solidity ^0.8.24;\n',
  [`${HOST_CONTRACTS}/ACL/@openzeppelin/contracts/Ownable.sol`]: 'pragma solidity ^0.8.24;\n',
  [`${HOST_CONTRACTS}/InputVerifier/contracts/InputVerifier.sol`]: IV_DEPLOYED,
  [`${HOST_CONTRACTS}/InputVerifier/contracts/ACL.sol`]: ACL_OLD,
  [`${HOST_CONTRACTS}/InputVerifier/contracts/shared/Shared.sol`]: SHARED_OLD,
};

/** The copies: upstream's file list minus the excluded bridge, each file's content as deployed, the proxy upstream's. */
const EXPECTED: Readonly<Record<string, string>> = {
  'ACL.sol': ACL_NEW,
  'InputVerifier.sol': IV_DEPLOYED,
  'shared/Shared.sol': SHARED_NEW,
  'emptyProxy/EmptyUUPSProxy.sol': PROXY,
};

/** Copies on disk are stored as `forge fmt` writes them, so expected content must be too. */
function fmt(content: string): string {
  return execFileSync('forge', ['fmt', '--raw', '-'], { encoding: 'utf8', input: content });
}

const ALL_TREES = { [UPSTREAM_COMMIT]: UPSTREAM_TREE, [OLDER_COMMIT]: OLDER_TREE, [DEPLOYED_COMMIT]: DEPLOYED_TREE };

/** A downloader serving one GitHub-shaped tarball per commit, recording each commit it is asked for. */
function serving(trees: Readonly<Record<string, Readonly<Record<string, string>>>>, calls: string[]): Downloader {
  const archives = new Map<string, string>();

  for (const [commit, files] of Object.entries(trees)) {
    const staging = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-archive-'));
    const root = `repository-${commit}`;

    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(staging, root, path)), { recursive: true });
      writeFileSync(join(staging, root, path), content);
    }

    const archive = join(staging, 'prepared.tar.gz');
    execFileSync('tar', ['-czf', archive, '-C', staging, root]);
    archives.set(commit, archive);
  }

  return (url, destination) => {
    const commit = url.slice(url.lastIndexOf('/') + 1);
    calls.push(commit);
    const archive = archives.get(commit);
    if (archive === undefined) throw new PinnedTreeDownloadError(`cannot download '${url}'`);
    copyFileSync(archive, destination);
  };
}

/** The digest of the expected copies, built the way they are stored. */
function expectedDigest(): string {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-expected-'));
  try {
    for (const [file, content] of Object.entries(EXPECTED)) {
      mkdirSync(dirname(join(scratch, file)), { recursive: true });
      writeFileSync(join(scratch, file), fmt(content));
    }
    return vendoredDigest(scratch);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const upstreamSource = {
  repository: 'https://github.com/zama-ai/fhevm',
  tag: 'v0.14.7',
  commit: UPSTREAM_COMMIT,
  from: UPSTREAM_FROM,
  ci: 'digest-only' as const,
  exclude: ['bridge/Bridge.sol'],
};

const deployedSource = {
  repository: 'https://github.com/zama-ai/zama-protocol',
  tag: 'main',
  commit: DEPLOYED_COMMIT,
  from: HOST_CONTRACTS,
  folders: ['ACL', 'InputVerifier'],
};

const deployedFromOlder = [{ tag: 'v0.12.5', commit: OLDER_COMMIT, files: ['InputVerifier.sol'] }];

/**
 * A workspace whose published package pins `./src/contracts` with both sources of truth. `copies` is what
 * the destination holds before the run; `older` replaces `deployedFromOlder` when given.
 */
function twoSourcesWorkspace(
  copies: Readonly<Record<string, string>>,
  older: readonly Record<string, unknown>[] = deployedFromOlder,
  recorded: string = expectedDigest(),
): {
  readonly root: string;
  readonly contracts: string;
  readonly sync: (options: {
    readonly ci: boolean;
    readonly download: Downloader;
    readonly digest?: boolean;
  }) => ReturnType<typeof syncPinnedVendored>;
} {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-two-sources-'));
  const contracts = join(root, 'gen', 'pkg', 'src', 'contracts');

  mkdirSync(contracts, { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');
  writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
  writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
  for (const [file, content] of Object.entries(copies)) {
    mkdirSync(dirname(join(contracts, file)), { recursive: true });
    writeFileSync(join(contracts, file), content);
  }

  const manifest = parseTestNpmManifest({
    packageJson: { published: { required: ['name'], excluded: ['private'] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './gen': { kind: 'dev', name: 'gen-dev', private: true, member: true, publishedRelPath: './gen/pkg' },
      './gen/pkg': {
        kind: 'published',
        name: 'gen',
        member: false,
        vendored: [
          {
            relPath: './src/contracts',
            source: { ...upstreamSource, digest: recorded },
            deployed: deployedSource,
            ...(older.length === 0 ? {} : { deployedFromOlder: older }),
            reason: 'source-commit',
          },
        ],
      },
    },
  });

  return {
    root,
    contracts,
    sync: ({ ci, download, digest }) =>
      syncPinnedVendored({
        workspaceRoot: root,
        manifest,
        check: false,
        ci,
        ...(digest === true ? { digest } : {}),
        download,
        cacheRoot: join(root, '.cache'),
      }),
  };
}

const formattedExpected = (): Record<string, string> =>
  Object.fromEntries(Object.entries(EXPECTED).map(([file, content]) => [file, fmt(content)]));

test('two sources: upstream decides the files, the deployed tree their content, and older files are proven against their release', () => {
  const { root, contracts, sync } = twoSourcesWorkspace({
    'ACL.sol': fmt(ACL_OLD),
    'Stale.sol': fmt('pragma solidity ^0.8.24;\ncontract Stale {}\n'),
  });
  try {
    const calls: string[] = [];
    const result = sync({ ci: false, download: serving(ALL_TREES, calls) });

    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.notes, []);
    assert.deepEqual([...calls].sort(), [UPSTREAM_COMMIT, OLDER_COMMIT, DEPLOYED_COMMIT].sort());
    for (const [file, content] of Object.entries(EXPECTED)) {
      assert.equal(readFileSync(join(contracts, file), 'utf8'), fmt(content), file);
    }
    assert.equal(existsSync(join(contracts, 'bridge', 'Bridge.sol')), false);
    assert.equal(existsSync(join(contracts, 'Stale.sol')), false);
    assert.ok(result.written.includes('removed ./src/contracts/Stale.sol'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a writing sync removes a file that is not .sol from a pinned folder, so the digest is the recorded one (VENDR-02.2)', () => {
  const { root, contracts, sync } = twoSourcesWorkspace({ 'ACL.sol': fmt(ACL_OLD), 'NOTES.md': 'a note\n' });
  try {
    const result = sync({ ci: false, download: serving(ALL_TREES, []) });

    assert.deepEqual(result.violations, []);
    assert.equal(existsSync(join(contracts, 'NOTES.md')), false);
    assert.ok(result.written.includes('removed ./src/contracts/NOTES.md'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('two sources: a written copy whose digest differs from the recorded one names the one writer, not a value to paste (NR-42a)', () => {
  const { root, sync } = twoSourcesWorkspace({}, deployedFromOlder, 'sha256-recorded');
  try {
    const result = sync({ ci: false, download: serving(ALL_TREES, []) });

    assert.equal(result.violations.length, 1);
    const message = result.violations[0]?.message ?? '';
    assert.match(message, /recorded digest is sha256-recorded, content is sha256-/);
    assert.match(message, /run 'fhevm-npm bump vendored \.\/gen --tag v0\.14\.7'/);
    assert.doesNotMatch(message, /"digest":/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--digest prints the upstream digest as information, never as a line to paste into npm-manifest.json (NR-42a)', (t) => {
  const { root, sync } = twoSourcesWorkspace({}, deployedFromOlder, 'sha256-recorded');
  try {
    const log = t.mock.method(console, 'log', () => {});
    sync({ ci: false, digest: true, download: serving(ALL_TREES, []) });

    const printed = log.mock.calls.map((call) => String(call.arguments[0])).join('\n');
    assert.match(
      printed,
      new RegExp(
        `^\\./gen/pkg \\./src/contracts at v0\\.14\\.7: ${expectedDigest().replace(/[+/]/g, '\\$&')} \\(npm-manifest\\.json currently records sha256-recorded\\)$`,
      ),
    );
    assert.doesNotMatch(printed, /"digest":/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('two sources: a deployed file that differs from upstream at its stated release is reported', () => {
  const { root, sync } = twoSourcesWorkspace(formattedExpected(), []);
  try {
    const result = sync({ ci: false, download: serving(ALL_TREES, []) });

    assert.deepEqual(result.violations, [
      {
        rule: 'vendored-sync',
        packageKey: './gen/pkg/src/contracts',
        message:
          'InputVerifier.sol: the deployed copy (https://github.com/zama-ai/zama-protocol at main) differs from ' +
          'https://github.com/zama-ai/fhevm at v0.14.7; if it was deployed from an older upstream tag, list ' +
          'it in deployedFromOlder with that tag',
      },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('two sources: a deployed file that upstream does not have, and a stale exclude, are reported', () => {
  const { root, sync } = twoSourcesWorkspace(formattedExpected());
  try {
    const trees = {
      ...ALL_TREES,
      [UPSTREAM_COMMIT]: Object.fromEntries(
        Object.entries(UPSTREAM_TREE).filter(([path]) => !path.endsWith('/ACL.sol') && !path.endsWith('/Bridge.sol')),
      ),
    };
    const result = sync({ ci: false, download: serving(trees, []) });

    assert.deepEqual(
      result.violations.map((violation) => violation.message),
      [
        'bridge/Bridge.sol: listed in exclude, but https://github.com/zama-ai/fhevm at v0.14.7 has no such file',
        'ACL.sol: deployed (https://github.com/zama-ai/zama-protocol at main), but https://github.com/zama-ai/fhevm ' +
          'at v0.14.7 has no such file',
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** The findings of a sync against `trees`, each asserted to be a wrong manifest value, never a read failure. */
function wrongValueFindings(trees: Readonly<Record<string, Readonly<Record<string, string>>>>): readonly string[] {
  const { root, sync } = twoSourcesWorkspace(formattedExpected());
  try {
    const messages = sync({ ci: false, download: serving(trees, []) }).violations.map((violation) => violation.message);
    for (const message of messages) {
      assert.doesNotMatch(message, /unable to read|pruned/, message);
    }
    return messages;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('a `from` absent at a readable commit is a finding, not a read failure (VENDI-10, VENDR-03.1)', () => {
  const moved = Object.fromEntries(
    Object.entries(UPSTREAM_TREE).map(([path, content]) => [path.replace(UPSTREAM_FROM, 'moved/contracts'), content]),
  );

  assert.deepEqual(wrongValueFindings({ ...ALL_TREES, [UPSTREAM_COMMIT]: moved }), [
    `${UPSTREAM_FROM} does not exist in https://github.com/zama-ai/fhevm at ${UPSTREAM_COMMIT}`,
  ]);
});

test('a deployed folder without contracts/ at a readable commit is a finding, not a read failure (VENDI-10, VENDR-03.2)', () => {
  const withoutFolder = Object.fromEntries(
    Object.entries(DEPLOYED_TREE).filter(([path]) => !path.includes('/InputVerifier/contracts/')),
  );

  assert.deepEqual(wrongValueFindings({ ...ALL_TREES, [DEPLOYED_COMMIT]: withoutFolder }), [
    `InputVerifier/contracts does not exist in https://github.com/zama-ai/zama-protocol at ${DEPLOYED_COMMIT}`,
  ]);
});

test('a deployedFromOlder file absent at its readable commit is a finding, not a read failure (VENDI-10, VENDR-03.2)', () => {
  const withoutFile = { [`${UPSTREAM_FROM}/ACL.sol`]: ACL_OLD };

  assert.deepEqual(wrongValueFindings({ ...ALL_TREES, [OLDER_COMMIT]: withoutFile }), [
    `${UPSTREAM_FROM}/InputVerifier.sol does not exist in https://github.com/zama-ai/fhevm at v0.12.5`,
  ]);
});

test('a file altered in a cached slot, with the same number of files, never passes (VENDI-13)', () => {
  // Upstream content reaches the copies only through the digest; deployed content is also compared with
  // upstream, except in CI mode on a digest-only source, where the digest is again what catches it.
  const cases = [
    {
      ci: false,
      commit: UPSTREAM_COMMIT,
      repository: 'fhevm',
      file: `${UPSTREAM_FROM}/emptyProxy/EmptyUUPSProxy.sol`,
      rule: 'NR-42a',
    },
    {
      ci: false,
      commit: DEPLOYED_COMMIT,
      repository: 'zama-protocol',
      file: `${HOST_CONTRACTS}/ACL/contracts/ACL.sol`,
      rule: 'vendored-sync',
    },
    {
      ci: true,
      commit: DEPLOYED_COMMIT,
      repository: 'zama-protocol',
      file: `${HOST_CONTRACTS}/ACL/contracts/ACL.sol`,
      rule: 'NR-42a',
    },
  ];
  for (const slot of cases) {
    const label = `${slot.repository}${slot.ci ? ' in CI mode' : ''}`;
    const { root, sync } = twoSourcesWorkspace(formattedExpected());
    try {
      assert.deepEqual(
        sync({ ci: slot.ci, download: serving(ALL_TREES, []) }).violations,
        [],
        `a clean first run, ${label}`,
      );
      const cached = join(
        root,
        '.cache',
        `zama-ai-${slot.repository}-${slot.commit}`,
        'extracted',
        `repository-${slot.commit}`,
        slot.file,
      );
      writeFileSync(cached, readFileSync(cached, 'utf8').replace('contract ', 'contract Altered'));

      const calls: string[] = [];
      const result = sync({ ci: slot.ci, download: serving(ALL_TREES, calls) });

      assert.deepEqual(calls, [], `the altered slot is reused, not downloaded again, ${label}`);
      assert.deepEqual(
        result.violations.map((violation) => violation.rule),
        [slot.rule],
        `an altered slot is caught, ${label}`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test('two sources: the digest computed from upstream is the digest of the copies the sync writes', () => {
  const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-digest-cache-'));
  try {
    const digest = upstreamEntryDigest(
      { source: upstreamSource, deployed: deployedSource, deployedFromOlder },
      serving(ALL_TREES, []),
      cacheRoot,
    );

    assert.equal(digest, expectedDigest());
  } finally {
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('two sources in CI mode: the deployed tree is compared, upstream is not read, and a note says so', () => {
  const { root, sync } = twoSourcesWorkspace(formattedExpected());
  try {
    const calls: string[] = [];
    const result = sync({ ci: true, download: serving({ [DEPLOYED_COMMIT]: DEPLOYED_TREE }, calls) });

    assert.deepEqual(calls, [DEPLOYED_COMMIT]);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.written, []);
    assert.deepEqual(result.notes, [
      'gen/pkg/src/contracts: compared with https://github.com/zama-ai/zama-protocol at main, but not with ' +
        'https://github.com/zama-ai/fhevm at v0.14.7 in CI mode, because npm-manifest.json sets "ci": ' +
        '"digest-only" on its source. Its copies match the recorded digest (VENDR-02.2); VENDR-03.1 to ' +
        "VENDR-03.4 are not decided. Run 'fhevm-npm sync vendored' where gh can read that repository to " +
        'decide VENDR-03.1 to VENDR-03.3.',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('two sources in CI mode: a copy that differs from the deployed tree is rewritten from it', () => {
  const copies = { ...formattedExpected(), 'ACL.sol': fmt(ACL_OLD) };
  const { root, contracts, sync } = twoSourcesWorkspace(copies);
  try {
    const result = sync({ ci: true, download: serving({ [DEPLOYED_COMMIT]: DEPLOYED_TREE }, []) });

    assert.equal(readFileSync(join(contracts, 'ACL.sol'), 'utf8'), fmt(ACL_NEW));
    assert.deepEqual(result.written, ['./src/contracts/ACL.sol']);
    assert.deepEqual(result.violations, []);
    assert.equal(result.notes.length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

////////////////////////////////////////////////////////////////////////////////
// Local copies
////////////////////////////////////////////////////////////////////////////////

/**
 * A workspace whose published package holds one local copy of `a.ts` per element of `sources`, each from that
 * folder; a folder of `present` exists and holds `a.ts`.
 */
function localWorkspace(input: { readonly sources: readonly string[]; readonly present: readonly string[] }): {
  readonly root: string;
  readonly sync: (check?: boolean) => ReturnType<typeof syncVendored>;
} {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-vendored-local-'));
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');
  mkdirSync(join(root, 'gen', 'pkg'), { recursive: true });
  writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
  writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
  for (const folder of input.present) {
    mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, folder, 'a.ts'), 'export const a = 1;\n');
  }
  const vendored = input.sources.map((folder, index) => {
    const relPath = `./copy${String(index)}`;
    mkdirSync(join(root, 'gen', 'pkg', relPath), { recursive: true });
    writeFileSync(join(root, 'gen', 'pkg', relPath, 'a.ts'), 'export const a = 1;\n');
    return { relPath, files: ['a.ts'], source: `./${folder}`, reason: 'dev-package' };
  });

  const manifest = parseTestNpmManifest({
    packageJson: { published: { required: ['name'], excluded: ['private'] } },
    packages: {
      '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
      './gen': { kind: 'dev', name: 'gen-dev', private: true, member: true, publishedRelPath: './gen/pkg' },
      './gen/pkg': {
        kind: 'published',
        name: 'gen',
        member: false,
        ...(vendored.length === 0 ? {} : { vendored }),
      },
    },
  });

  return { root, sync: (check = true) => syncVendored({ workspaceRoot: root, manifest, check }) };
}

test('local copies that disagree on their source are a finding, not an error (VENDR-01.2)', () => {
  const { root, sync } = localWorkspace({ sources: ['lib/a', 'lib/b'], present: ['lib/a', 'lib/b'] });
  try {
    const result = sync();
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /disagree on their source: \.\/lib\/a, \.\/lib\/b/);
    assert.equal(result.violations[0]?.subRule, 'VENDR-01.2');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a local source folder that does not exist is a finding, not an error (VENDR-02.1)', () => {
  const { root, sync } = localWorkspace({ sources: ['lib/a'], present: [] });
  try {
    const result = sync();
    assert.equal(result.violations.length, 1);
    assert.match(result.violations[0]?.message ?? '', /vendored source '\.\/lib\/a' does not exist/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a manifest without a local copy has nothing to sync, and no error', () => {
  const { root, sync } = localWorkspace({ sources: [], present: [] });
  try {
    const result = sync();
    assert.deepEqual(result.violations, []);
    assert.equal(result.inspected, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a writing sync creates the missing folder of a local copy (VENDR-02)', () => {
  const { root, sync } = localWorkspace({ sources: ['lib/a'], present: ['lib/a'] });
  try {
    rmSync(join(root, 'gen', 'pkg', 'copy0'), { recursive: true, force: true });
    const result = sync(false);
    assert.deepEqual(result.violations, []);
    assert.equal(readFileSync(join(root, 'gen', 'pkg', 'copy0', 'a.ts'), 'utf8'), 'export const a = 1;\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sync vendored --local writes the local copies and never reads a pinned tree (A5)', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-sync-vendored-only-local-'));
  try {
    writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');
    mkdirSync(join(root, 'lib'), { recursive: true });
    writeFileSync(join(root, 'lib', 'a.ts'), 'export const a = 2;\n');
    mkdirSync(join(root, 'gen', 'pkg', 'copy'), { recursive: true });
    writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
    writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
    writeFileSync(join(root, 'gen', 'pkg', 'copy', 'a.ts'), 'export const a = 1;\n');
    const manifest = parseTestNpmManifest({
      packageJson: { published: { required: ['name'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', name: 'workspace', private: true, member: false },
        './gen': {
          kind: 'dev',
          name: 'gen-dev',
          private: true,
          member: true,
          publishedRelPath: './gen/pkg',
          vendored: [
            {
              relPath: './internal/zama-config',
              source: {
                repository: 'https://github.com/zama-ai/fhevm-npm-no-such-repository',
                tag: 'v0.0.1',
                commit: source.commit,
                from: 'library-solidity/config',
                digest: 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
              },
              reason: 'source-commit',
            },
          ],
        },
        './gen/pkg': {
          kind: 'published',
          name: 'gen',
          member: false,
          vendored: [{ relPath: './copy', files: ['a.ts'], source: './lib', reason: 'dev-package' }],
        },
      },
    });

    const report = syncVendoredCommand({ workspaceRoot: root, manifest, check: false, local: true, verbose: false });

    assert.equal(report.command, 'sync-vendored --local');
    assert.deepEqual(report.violations, []);
    assert.equal(readFileSync(join(root, 'gen', 'pkg', 'copy', 'a.ts'), 'utf8'), 'export const a = 2;\n');
    assert.equal(existsSync(join(root, 'gen', 'internal', 'zama-config')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
