import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { bumpVendored, editPinnedSources, normalizeRepository, resolveTag } from '../base/bump-vendored.ts';
import { type Downloader, PinnedTreeDownloadError } from '../base/vendored-download.ts';
import { type CheckRuleResult, checkRule } from '../commands/check-rule.ts';
import { bumpReport } from '../commands/bump-vendored.ts';

const REPOSITORY = 'https://github.com/zama-ai/fhevm';
const OLD = '07fb05fb75f0aa6cea934088640ddb4539d0b1b9';
const NEW = '096ad11a3ac3aff466f2a5cf03788eae655311ca';
const OTHER = 'https://github.com/zama-ai/other';

/** A downloader answering per commit, each with a GitHub-shaped tarball; nothing reaches the network. */
function serving(trees: Readonly<Record<string, Readonly<Record<string, string>>>>): Downloader {
  const archives = new Map<string, string>();
  for (const [commit, files] of Object.entries(trees)) {
    const staging = mkdtempSync(join(tmpdir(), 'fhevm-npm-bump-archive-'));
    const root = `fhevm-${commit}`;
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(staging, root, path, '..'), { recursive: true });
      writeFileSync(join(staging, root, path), content);
    }
    const archive = join(staging, 'prepared.tar.gz');
    execFileSync('tar', ['-czf', archive, '-C', staging, root]);
    archives.set(commit, archive);
  }
  return (url, destination) => {
    const commit = url.slice(url.lastIndexOf('/') + 1);
    const archive = archives.get(commit);
    if (archive === undefined) throw new Error(`no archive prepared for ${url}`);
    copyFileSync(archive, destination);
  };
}

const remoteRefs = (_repository: string, tag: string): string =>
  tag === 'v0.13.6' ? `deadbeef\trefs/tags/v0.13.6\n${NEW}\trefs/tags/v0.13.6^{}\n` : '';

/** Copies on disk are stored as `forge fmt` writes them, so the fixture must be too or it reads as drift. */
function fmt(source: string): string {
  return execFileSync('forge', ['fmt', '--raw', '-'], { encoding: 'utf8', input: source });
}

const ACL_OLD = 'pragma solidity ^0.8.24;\ncontract ACL { uint256 x; }\n';
const ACL_NEW = 'pragma solidity ^0.8.24;\ncontract ACL { uint256 x; uint256 y; }\n';
const CONFIG = 'pragma solidity ^0.8.24;\nlibrary ZamaConfig { uint256 constant A = 1; }\n';

function workspace(): { root: string; manifestFile: string; cacheRoot: string } {
  const root = mkdtempSync(join(process.cwd(), '.tmp-bump-vendored-'));
  // Building the fixture runs `forge fmt`; if that fails, the test's own cleanup never starts.
  try {
    mkdirSync(join(root, 'gen', 'pkg', 'src', 'contracts'), { recursive: true });
    mkdirSync(join(root, 'gen', 'internal', 'zama-config'), { recursive: true });
    mkdirSync(join(root, 'lib', 'pkg', 'src', 'other'), { recursive: true });
    writeFileSync(join(root, 'gen', 'package.json'), '{"name":"gen-dev","private":true}\n');
    writeFileSync(join(root, 'gen', 'pkg', 'package.json'), '{"name":"gen"}\n');
    writeFileSync(join(root, 'lib', 'pkg', 'package.json'), '{"name":"lib"}\n');
    writeFileSync(join(root, 'gen', 'pkg', 'src', 'contracts', 'ACL.sol'), fmt(ACL_OLD));
    writeFileSync(join(root, 'gen', 'internal', 'zama-config', 'ZamaConfig.sol'), fmt(CONFIG));
    writeFileSync(join(root, 'lib', 'pkg', 'src', 'other', 'Other.sol'), 'pragma solidity ^0.8.24;\n');
    writeFileSync(join(root, '.prettierrc'), '{ "printWidth": 120 }\n');
    writeFileSync(join(root, 'package.json'), '{"name":"workspace","private":true}\n');

    const pin = (from: string, digest: string) => ({
      repository: REPOSITORY,
      tag: 'v0.13.2',
      commit: OLD,
      digest,
      from,
    });
    const manifest = {
      packageJson: { published: { required: ['name', 'version'], excluded: ['private'] } },
      packages: {
        '.': { kind: 'workspace-root', type: 'esm', browser: false, name: 'workspace', private: true, member: false },
        './gen': {
          kind: 'dev',
          type: 'esm',
          browser: false,
          name: 'gen-dev',
          private: true,
          member: true,
          publishedRelPath: './gen/pkg',
          vendored: [
            {
              relPath: './internal/zama-config',
              source: pin('library-solidity/config', 'sha256-old1'),
              reason: 'source-commit',
            },
          ],
        },
        './gen/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'gen',
          member: false,
          vendored: [
            {
              relPath: './src/contracts',
              source: pin('host-contracts/contracts', 'sha256-old2'),
              reason: 'source-commit',
            },
          ],
        },
        './lib/pkg': {
          kind: 'published',
          type: 'esm',
          browser: false,
          name: 'lib',
          member: false,
          vendored: [
            {
              relPath: './src/other',
              source: { repository: OTHER, tag: 'v1', commit: OLD, digest: 'sha256-other', from: 'x' },
              reason: 'source-commit',
            },
          ],
        },
      },
    };
    const manifestFile = join(root, 'npm-manifest.json');
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
    const cacheRoot = mkdtempSync(join(tmpdir(), 'fhevm-npm-bump-cache-'));
    return { root, manifestFile, cacheRoot };
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}

const trees = {
  [NEW]: {
    'host-contracts/contracts/ACL.sol': ACL_NEW,
    'host-contracts/contracts/shared/New.sol': 'pragma solidity ^0.8.24;\ncontract New {}\n',
    'library-solidity/config/ZamaConfig.sol': CONFIG,
  },
};

test('the tag resolves to its peeled commit, and a lightweight tag to the plain ref', () => {
  assert.equal(resolveTag(REPOSITORY, 'v0.13.6', remoteRefs), NEW);
  assert.equal(
    resolveTag(REPOSITORY, 'light', () => `${OLD}\trefs/tags/light\n`),
    OLD,
  );
  assert.throws(() => resolveTag(REPOSITORY, 'nope', remoteRefs), /has no tag 'nope'/);
  assert.equal(normalizeRepository('https://github.com/zama-ai/fhevm.git/'), REPOSITORY);
});

test('every pin from the repository moves together; another repository is untouched', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  process.env['FHEVM_NPM_TEST_CACHE'] = cacheRoot;
  try {
    const result = await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      repository: `${REPOSITORY}.git`,
      tag: 'v0.13.6',
      check: false,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    assert.equal(result.commit, NEW);
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.entries.map((entry) => `${entry.packageKey} ${entry.relPath}`).sort(), [
      './gen ./internal/zama-config',
      './gen/pkg ./src/contracts',
    ]);

    // The manifest: both fhevm pins moved with fresh digests, the other repository's did not.
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as {
      packages: Record<string, { vendored: Array<{ source: { tag: string; commit: string; digest: string } }> }>;
    };
    for (const key of ['./gen', './gen/pkg']) {
      const source = manifest.packages[key]!.vendored[0]!.source;
      assert.equal(source.tag, 'v0.13.6');
      assert.equal(source.commit, NEW);
      assert.match(source.digest, /^sha256-/);
      assert.notEqual(source.digest, 'sha256-old1');
    }
    assert.equal(manifest.packages['./lib/pkg']!.vendored[0]!.source.commit, OLD);
    assert.equal(manifest.packages['./lib/pkg']!.vendored[0]!.source.digest, 'sha256-other');
    assert.equal(result.manifestWritten, true);

    // The copies: ACL rewritten, a new upstream file adopted, the unchanged config left alone.
    const acl = readFileSync(join(root, 'gen', 'pkg', 'src', 'contracts', 'ACL.sol'), 'utf8');
    assert.match(acl, /uint256 y;/);
    assert.ok(existsSync(join(root, 'gen', 'pkg', 'src', 'contracts', 'shared', 'New.sol')));
    const written = result.sync?.written ?? [];
    assert.ok(written.some((path) => path.endsWith('src/contracts/ACL.sol')));
    assert.ok(!written.some((path) => path.includes('zama-config')), 'config bytes did not change');

    // The provenance block in each owning package.json follows.
    for (const dir of [join(root, 'gen'), join(root, 'gen', 'pkg')]) {
      const packageJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        fhevm: { vendoredFrom: { tag: string; commit: string } };
      };
      assert.equal(packageJson.fhevm.vendoredFrom.tag, 'v0.13.6');
      assert.equal(packageJson.fhevm.vendoredFrom.commit, NEW);
    }
    assert.ok(!existsSync(join(root, 'lib', 'pkg', 'package.json.bak')));
    assert.equal(
      JSON.parse(readFileSync(join(root, 'lib', 'pkg', 'package.json'), 'utf8')).fhevm,
      undefined,
      'the other repository owner is untouched',
    );

    // A second run at the same tag is a no-op: nothing to write, no violation.
    const again = await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      tag: 'v0.13.6',
      check: true,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    assert.deepEqual(again.violations, []);
    assert.ok(again.entries.every((entry) => !entry.copiesChange));
    assert.equal(again.manifestWritten, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

/** The `tag` of the fhevm pins after a bump of `./gen` with `options`, in the manifest and in each `vendoredFrom`. */
async function tagsAfterBump(options: { readonly tag?: string; readonly commit?: string }): Promise<unknown[]> {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      ...options,
      check: false,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as Record<string, unknown>;
    const packages = manifest['packages'] as Record<string, { vendored: Array<{ source: Record<string, unknown> }> }>;
    const declared = [join(root, 'gen'), join(root, 'gen', 'pkg')].map((dir) => {
      const packageJson = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        fhevm: { vendoredFrom: Record<string, unknown> };
      };
      assert.equal(packageJson.fhevm.vendoredFrom['commit'], NEW);
      return packageJson.fhevm.vendoredFrom['tag'];
    });
    for (const key of ['./gen', './gen/pkg']) assert.equal(packages[key]!.vendored[0]!.source['commit'], NEW);
    return [
      packages['./gen']!.vendored[0]!.source['tag'],
      packages['./gen/pkg']!.vendored[0]!.source['tag'],
      ...declared,
    ];
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
}

test('bump --commit without --tag pins the commit and records no tag (D2)', async () => {
  assert.deepEqual(await tagsAfterBump({ commit: NEW }), [undefined, undefined, undefined, undefined]);
});

test('bump --commit records --tag only when the tag names the commit upstream (W2)', async () => {
  assert.deepEqual(await tagsAfterBump({ tag: 'v0.13.6', commit: NEW }), ['v0.13.6', 'v0.13.6', 'v0.13.6', 'v0.13.6']);
  assert.deepEqual(await tagsAfterBump({ tag: 'v9.9.9', commit: NEW }), [undefined, undefined, undefined, undefined]);
});

test('a tagless pin is bumped to a tag, and back to a commit without tag', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    editManifestJson(manifestFile, (manifest) => {
      delete payloadSource(manifest)['tag'];
    });
    const common = {
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      check: false,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    };
    const tagged = await bumpVendored({ ...common, tag: 'v0.13.6' });
    assert.deepEqual(tagged.violations, []);
    assert.equal(payloadSource(JSON.parse(readFileSync(manifestFile, 'utf8')))['tag'], 'v0.13.6');

    const back = await bumpVendored({ ...common, commit: OLD, download: serving({ [OLD]: trees[NEW] }) });
    assert.deepEqual(back.violations, []);
    assert.equal(payloadSource(JSON.parse(readFileSync(manifestFile, 'utf8')))['tag'], undefined);
    assert.equal(payloadSource(JSON.parse(readFileSync(manifestFile, 'utf8')))['commit'], OLD);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('bump without --tag and without --commit is refused', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    await assert.rejects(
      bumpVendored({ workspaceRoot: root, manifestFile, selector: './gen', check: true, remoteRefs, cacheRoot }),
      /--tag or --commit/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('--check writes nothing and names what would move', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    const before = readFileSync(manifestFile, 'utf8');
    const result = await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen/',
      tag: 'v0.13.6',
      check: true,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    assert.equal(readFileSync(manifestFile, 'utf8'), before);
    // The contracts tree differs upstream, the config tree does not — said per entry, without writing.
    const byPath = new Map(result.entries.map((entry) => [entry.relPath, entry.copiesChange]));
    assert.equal(byPath.get('./src/contracts'), true);
    assert.equal(byPath.get('./internal/zama-config'), false);
    assert.equal(readFileSync(join(root, 'gen', 'pkg', 'src', 'contracts', 'ACL.sol'), 'utf8'), fmt(ACL_OLD));
    assert.ok(result.violations.some((v) => v.rule === 'vendored-bump' && /v0\.13\.2 → v0\.13\.6/.test(v.message)));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('a selection that pins nothing, or several repositories without --repository, is refused', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  const common = {
    workspaceRoot: root,
    manifestFile,
    tag: 'v1',
    commit: NEW,
    check: true,
    download: serving(trees),
    remoteRefs,
  };
  try {
    await assert.rejects(bumpVendored({ ...common, selector: './nothing' }), /is pinned/);
    await assert.rejects(
      bumpVendored({ ...common, selector: './gen', repository: 'https://github.com/zama-ai/nothing' }),
      /pins https:\/\/github\.com\/zama-ai\/nothing/,
    );
    // `.` covers every package, and the workspace pins two upstreams: ambiguous without --repository.
    await assert.rejects(bumpVendored({ ...common, selector: '.' }), /pins 2 repositories.*pass --repository/);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('the manifest edit touches the moved fields only: expanded objects, escapes and spacing survive', () => {
  const text = `{
  "foundry": {
    "version": "1.5.1"
  },
  "packages": {
    "./gen": {
      "note": "a \\u2014 dash and a literal — dash",
      "vendored": [
        { "relPath": "./ts", "source": "./common/src", "reason": "dev-package" },
        {
          "relPath": "./internal/zama-config",
          "source": {
            "repository": "https://github.com/zama-ai/fhevm",
            "tag": "v0.13.2",
            "commit": "${OLD}",
            "from": "library-solidity/config"
          },
          "reason": "source-commit"
        }
      ]
    },
    "./gen/pkg": {
      "vendored": [
        {
          "relPath": "./src/contracts",
          "source": {
            "repository": "https://github.com/zama-ai/fhevm",
            "tag": "v0.13.2",
            "commit": "${OLD}",
            "digest": "sha256-old",
            "from": "host-contracts/contracts"
          },
          "reason": "source-commit"
        }
      ]
    }
  }
}
`;
  const json = JSON.parse(text) as Parameters<typeof editPinnedSources>[1];
  for (const pkg of Object.values(json.packages)) {
    for (const element of pkg.vendored ?? []) {
      if (typeof element.source === 'string') continue;
      element.source.tag = 'v0.13.6';
      element.source.commit = NEW;
      element.source.digest = 'sha256-new';
    }
  }
  const edited = editPinnedSources(text, json);
  const expected = text
    .replaceAll('"tag": "v0.13.2"', '"tag": "v0.13.6"')
    .replaceAll(`"commit": "${OLD}"`, `"commit": "${NEW}"`)
    .replace('"digest": "sha256-old"', '"digest": "sha256-new"')
    .replace(
      `"commit": "${NEW}",\n            "from": "library-solidity/config"`,
      `"commit": "${NEW}",\n            "digest": "sha256-new",\n            "from": "library-solidity/config"`,
    );
  assert.equal(edited, expected);
  assert.deepEqual(JSON.parse(edited), json);
});

test('a pinned copy whose folder is missing is written, folder included (VENDR-02)', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    rmSync(join(root, 'gen', 'internal', 'zama-config'), { recursive: true, force: true });
    const result = await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      repository: REPOSITORY,
      tag: 'v0.13.6',
      check: false,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    assert.deepEqual(result.violations, []);
    assert.ok(existsSync(join(root, 'gen', 'internal', 'zama-config', 'ZamaConfig.sol')));
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('a bump whose sync fails leaves the manifest as it was (VENDR-02)', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    const before = readFileSync(manifestFile, 'utf8');
    rmSync(join(root, 'gen', 'package.json'));
    await assert.rejects(
      bumpVendored({
        workspaceRoot: root,
        manifestFile,
        selector: './gen',
        repository: REPOSITORY,
        tag: 'v0.13.6',
        check: false,
        download: serving(trees),
        remoteRefs,
        cacheRoot,
      }),
    );
    assert.equal(readFileSync(manifestFile, 'utf8'), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('the manifest edit finds each source by its JSON position: a brace or a quote inside a string is no boundary', () => {
  const text = `{
  "packages": {
    "./gen": {
      "note": "a string that reads \\"source\\": { like a block }",
      "vendored": [
        {
          "relPath": "./src/contracts",
          "source": {
            "repository": "https://github.com/zama-ai/fhevm",
            "tag": "v0.13.2-rc}\\"1",
            "commit": "${OLD}",
            "from": "host-contracts/contracts"
          },
          "reason": "source-commit"
        }
      ]
    }
  }
}
`;
  const json = JSON.parse(text) as Parameters<typeof editPinnedSources>[1];
  const element = json.packages['./gen']!.vendored![0] as { source: { tag: string; commit: string; digest?: string } };
  element.source.tag = 'v0.13.6';
  element.source.commit = NEW;
  element.source.digest = 'sha256-new';

  const edited = JSON.parse(editPinnedSources(text, json)) as typeof json;
  const source = (edited.packages['./gen']!.vendored![0] as typeof element).source;
  assert.deepEqual([source.tag, source.commit, source.digest], ['v0.13.6', NEW, 'sha256-new']);
});

test('--check reports a deployedFromOlder tag that names another commit upstream, or none (VENDR-03.4)', async () => {
  const { root, manifestFile, cacheRoot } = workspace();
  try {
    const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as {
      packages: Record<string, { vendored: Record<string, unknown>[] }>;
    };
    Object.assign(manifest.packages['./gen/pkg']!.vendored[0]!, {
      deployed: {
        repository: 'https://github.com/zama-ai/deployed',
        tag: 'main',
        commit: OLD,
        from: 'contracts',
        folders: ['ACL'],
      },
      deployedFromOlder: [
        { tag: 'v0.13.6', commit: OLD, files: ['ACL.sol'] },
        { tag: 'v0.0.1', commit: OLD, files: ['Other.sol'] },
      ],
    });
    writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

    const result = await bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen/pkg',
      tag: 'v0.13.6',
      check: true,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
    const messages = result.violations.map((violation) => violation.message);
    assert.ok(
      messages.some((message) => message.includes(`deployedFromOlder tag v0.13.6 names ${NEW}, not ${OLD}`)),
      messages.join('\n'),
    );
    assert.ok(
      messages.some((message) => message.includes('deployedFromOlder tag v0.0.1: ') && message.includes('has no tag')),
      messages.join('\n'),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(cacheRoot, { recursive: true, force: true });
  }
});

test('a writing bump never records a cache slot altered after an earlier read (VENDI-15)', async () => {
  const bump = (root: string, manifestFile: string, cacheRoot: string, check: boolean) =>
    bumpVendored({
      workspaceRoot: root,
      manifestFile,
      selector: './gen',
      repository: REPOSITORY,
      tag: 'v0.13.6',
      check,
      download: serving(trees),
      remoteRefs,
      cacheRoot,
    });
  const recorded = (manifestFile: string): string =>
    (
      JSON.parse(readFileSync(manifestFile, 'utf8')) as {
        packages: Record<string, { vendored: Array<{ source: { digest: string } }> }>;
      }
    ).packages['./gen/pkg']!.vendored[0]!.source.digest;

  const clean = workspace();
  const altered = workspace();
  try {
    await bump(clean.root, clean.manifestFile, clean.cacheRoot, false);

    // An earlier read fills the cache; then one cached file changes, and the number of files does not.
    await bump(altered.root, altered.manifestFile, altered.cacheRoot, true);
    const cached = join(
      altered.cacheRoot,
      `zama-ai-fhevm-${NEW}`,
      'extracted',
      `fhevm-${NEW}`,
      'host-contracts/contracts/ACL.sol',
    );
    writeFileSync(cached, readFileSync(cached, 'utf8').replace('contract ACL', 'contract Altered'));
    const result = await bump(altered.root, altered.manifestFile, altered.cacheRoot, false);

    assert.deepEqual(result.violations, []);
    assert.equal(
      recorded(altered.manifestFile),
      recorded(clean.manifestFile),
      'the digest of upstream, not of the slot',
    );
    assert.doesNotMatch(
      readFileSync(join(altered.root, 'gen', 'pkg', 'src', 'contracts', 'ACL.sol'), 'utf8'),
      /Altered/,
    );
  } finally {
    for (const { root, cacheRoot } of [clean, altered]) {
      rmSync(root, { recursive: true, force: true });
      rmSync(cacheRoot, { recursive: true, force: true });
    }
  }
});

////////////////////////////////////////////////////////////////////////////////
// check --rule VENDR-03
////////////////////////////////////////////////////////////////////////////////

const FORGE_VERSION = '1.5.1-v1.5.1';

/**
 * The fixture with its fhevm pins bumped to v0.13.6, so each records the digest upstream implies; the pin of another
 * repository, which no tree serves, is dropped, and `foundry.version` set.
 */
async function bumpedWorkspace(): Promise<{ root: string; manifestFile: string; cacheRoot: string }> {
  const fixture = workspace();
  await bumpVendored({
    workspaceRoot: fixture.root,
    manifestFile: fixture.manifestFile,
    selector: './gen',
    repository: REPOSITORY,
    tag: 'v0.13.6',
    check: false,
    download: serving(trees),
    remoteRefs,
    cacheRoot: fixture.cacheRoot,
  });
  editManifestJson(fixture.manifestFile, (manifest) => {
    delete (manifest['packages'] as Record<string, Record<string, unknown>>)['./lib/pkg']!['vendored'];
    manifest['foundry'] = { version: FORGE_VERSION };
  });
  // check --rule reads the CEL index for every rule; VENDR-03 has no CEL rule.
  mkdirSync(join(fixture.root, 'fhevm-npm', 'engine', 'cel'), { recursive: true });
  writeFileSync(join(fixture.root, 'fhevm-npm', 'engine', 'cel', 'npm-manifest.rules.json'), '{ "rules": [] }\n');
  return fixture;
}

function editManifestJson(file: string, edit: (manifest: Record<string, unknown>) => void): void {
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  edit(manifest);
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** The pinned source of `./gen/pkg`, in a parsed manifest. */
function payloadSource(manifest: Record<string, unknown>): Record<string, unknown> {
  const packages = manifest['packages'] as Record<string, { vendored: Array<{ source: Record<string, unknown> }> }>;
  return packages['./gen/pkg']!.vendored[0]!.source;
}

/** check --rule VENDR-03 on the bumped fixture, after `mutate`, reading upstream through the readers given. */
async function checkUpstream(
  readers: {
    readonly download?: Downloader;
    readonly remoteRefs?: (repository: string, tag: string) => string;
    readonly forgeVersion?: string;
  } = {},
  mutate: (manifestFile: string) => void = () => {},
): Promise<CheckRuleResult> {
  const fixture = await bumpedWorkspace();
  try {
    mutate(fixture.manifestFile);
    return await checkRule({
      workspaceRoot: fixture.root,
      ruleId: 'VENDR-03',
      upstream: {
        download: readers.download ?? serving(trees),
        remoteRefs: readers.remoteRefs ?? remoteRefs,
        cacheRoot: fixture.cacheRoot,
        readForgeVersion: () => `forge Version: ${readers.forgeVersion ?? FORGE_VERSION}\n`,
      },
    });
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
    rmSync(fixture.cacheRoot, { recursive: true, force: true });
  }
}

test('check --rule VENDR-03: each pin agrees with upstream, so the rule holds', async () => {
  assert.deepEqual(await checkUpstream(), { findings: [], undecided: [], exitCode: 0 });
});

test('check --rule VENDR-03: a recorded digest that is not the implied one is a VENDR-03.3 finding', async () => {
  const result = await checkUpstream({}, (file) =>
    editManifestJson(file, (manifest) => {
      payloadSource(manifest)['digest'] = 'sha256-recorded';
    }),
  );

  assert.equal(result.exitCode, 1, JSON.stringify(result));
  assert.deepEqual(
    result.findings.map((line) => line.split(' ')[0]),
    ['VENDR-03.3'],
    JSON.stringify(result),
  );
});

test('check --rule VENDR-03: a tag that names another commit upstream is a VENDR-03.4 finding', async () => {
  const result = await checkUpstream({
    remoteRefs: (_repository, tag) => (tag === 'v0.13.6' ? `${OLD}\trefs/tags/v0.13.6\n` : ''),
  });

  assert.equal(result.exitCode, 1, JSON.stringify(result));
  assert.ok(
    result.findings.length > 0 && result.findings.every((line) => line.startsWith('VENDR-03.4 ')),
    JSON.stringify(result),
  );
});

test('check --rule VENDR-03: an exclude that names no file upstream is a VENDR-03.1 finding', async () => {
  const result = await checkUpstream({}, (file) =>
    editManifestJson(file, (manifest) => {
      payloadSource(manifest)['exclude'] = ['Gone.sol'];
    }),
  );

  assert.equal(result.exitCode, 1, JSON.stringify(result));
  assert.ok(
    result.findings.some((line) => line.startsWith('VENDR-03.1 ') && line.includes('Gone.sol')),
    JSON.stringify(result),
  );
});

test('check --rule VENDR-03: an upstream that cannot be read is not decided, never a finding', async () => {
  const result = await checkUpstream({
    download: () => {
      throw new PinnedTreeDownloadError('cannot download it');
    },
  });

  assert.deepEqual(result.findings, [], JSON.stringify(result));
  assert.match(result.undecided.join('\n'), /cannot download it/);
  assert.equal(result.exitCode, 2);
});

test('check --rule VENDR-03: a forge not at foundry.version leaves .1 to .3 undecided, and .4 is still decided', async () => {
  const holds = await checkUpstream({ forgeVersion: '0.0.1-v0.0.1' });

  assert.deepEqual(holds.findings, [], JSON.stringify(holds));
  assert.match(holds.undecided.join('\n'), /forge is '0\.0\.1-v0\.0\.1', not foundry\.version '1\.5\.1-v1\.5\.1'/);
  assert.equal(holds.exitCode, 2);

  const wrongTag = await checkUpstream({
    forgeVersion: '0.0.1-v0.0.1',
    remoteRefs: (_repository, tag) => (tag === 'v0.13.6' ? `${OLD}\trefs/tags/v0.13.6\n` : ''),
  });
  assert.equal(wrongTag.exitCode, 1, JSON.stringify(wrongTag));
  assert.ok(
    wrongTag.findings.every((line) => line.startsWith('VENDR-03.4 ')),
    JSON.stringify(wrongTag),
  );
});

test('the report of a bump whose copies failed to sync says the manifest was not written, and how to restore them', () => {
  const finding = { rule: 'vendored-sync' as const, packageKey: './gen/pkg/src/contracts', message: 'a finding' };
  const entry = {
    packageKey: './gen/pkg',
    relPath: './src/contracts',
    from: { tag: 'v0.13.2', commit: OLD },
    to: { tag: 'v0.13.6', commit: NEW, digest: 'sha256-new' },
    copiesChange: true,
  };
  const base = { repository: REPOSITORY, commit: NEW, entries: [entry] };

  const failedSync = bumpReport(
    {
      ...base,
      manifestWritten: false,
      sync: {
        inspected: 1,
        destinations: ['./src/contracts'],
        written: ['./src/contracts/ACL.sol'],
        notes: [],
        violations: [finding],
      },
      violations: [finding],
    },
    false,
  );
  assert.ok(
    failedSync.notes?.includes(
      "npm-manifest.json not written: the copies did not sync; run 'fhevm-npm sync vendored' to put them back at the recorded pins",
    ),
    JSON.stringify(failedSync.notes),
  );

  const unread = bumpReport({ ...base, manifestWritten: false, sync: undefined, violations: [finding] }, false);
  assert.ok(unread.notes?.includes('npm-manifest.json not written'), JSON.stringify(unread.notes));
});

test('check --rule VENDR-03: a pin without tag has no tag to resolve, and the rule holds (VENDD-03)', async () => {
  const result = await checkUpstream({ remoteRefs: () => '' }, (file) =>
    editManifestJson(file, (manifest) => {
      for (const element of Object.values(manifest['packages'] as Record<string, { vendored?: unknown[] }>)) {
        for (const each of element.vendored ?? []) delete (each as { source: Record<string, unknown> }).source['tag'];
      }
    }),
  );

  assert.deepEqual(result, { findings: [], undecided: [], exitCode: 0 });
});

test('check --rule VENDR-03: the digest finding of a pin without tag says to bump it with --commit', async () => {
  const result = await checkUpstream({}, (file) =>
    editManifestJson(file, (manifest) => {
      delete payloadSource(manifest)['tag'];
      payloadSource(manifest)['digest'] = 'sha256-recorded';
    }),
  );

  assert.equal(result.exitCode, 1, JSON.stringify(result));
  assert.equal(result.findings.length, 1, JSON.stringify(result));
  assert.match(result.findings[0] ?? '', /^VENDR-03\.3 .*bump vendored \.\/gen --commit [0-9a-f]{40}'/);
});
