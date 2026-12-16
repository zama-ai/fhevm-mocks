import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import type { NpmManifest } from '../manifest.ts';
import { pathStatus } from '../base/path-status.ts';

const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));
const ROOT = '/ws';
const TOOL_ROOT = '/ws/validator';

const PINNED = {
  repository: 'https://github.com/example/upstream',
  tag: 'v1.2.3',
  commit: '0123456789abcdef0123456789abcdef01234567',
  from: 'contracts',
};

/** Only the fields that pathStatus reads: the loader is not under test here. */
const MANIFEST = {
  inventory: { exclude: ['./excluded'] },
  generations: { fam: { current: './fam/v2', previous: './fam/v1' } },
  packages: {
    '.': { kind: 'workspace-root' },
    './shared': { kind: 'shared-helper', member: true },
    './fam/v1': { kind: 'dev', member: true, publishedRelPath: './fam/v1/pkg' },
    './fam/v1/pkg': { kind: 'published', member: false },
    './fam/v2': { kind: 'dev', member: true, publishedRelPath: './fam/v2/pkg' },
    './fam/v2/pkg': {
      kind: 'published',
      member: true,
      vendored: [
        { relPath: './src/contracts', source: PINNED },
        { relPath: './ts', files: ['copied.ts'], source: './shared/src' },
      ],
    },
    './fam/v2/pkg/ts': { kind: 'non-package' },
    './hh': { kind: 'workspace-root' },
    './hh/plugin': { kind: 'dev', member: true, memberOf: './hh', publishedRelPath: './hh/plugin/pkg' },
    './hh/plugin/pkg': { kind: 'published', member: true, memberOf: './hh' },
    './hh/plugin/test-consumer/esm': { kind: 'standalone' },
  },
} as unknown as NpmManifest;

function status(path: string) {
  return pathStatus({ workspaceRoot: ROOT, toolRoot: TOOL_ROOT, manifest: MANIFEST, path });
}

test('a file of a member is editable, and names its package, kind and installation root', () => {
  const result = status('/ws/hh/plugin/src/index.ts');
  assert.equal(result.path, './hh/plugin/src/index.ts');
  assert.equal(result.package, './hh/plugin');
  assert.equal(result.kind, 'dev');
  assert.equal(result.installationRoot, './hh');
  assert.equal(result.status, 'editable');
  assert.deepEqual(result.reasons, []);
});

test('a member without memberOf installs at the workspace root', () => {
  assert.equal(status('/ws/shared/index.ts').installationRoot, '.');
});

test('a published package names its dev owner', () => {
  const result = status('/ws/hh/plugin/pkg/src/index.ts');
  assert.equal(result.package, './hh/plugin/pkg');
  assert.equal(result.devOwner, './hh/plugin');
  assert.equal(result.installationRoot, './hh');
});

test('a standalone project installs in its own folder', () => {
  assert.equal(status('/ws/hh/plugin/test-consumer/esm/index.ts').installationRoot, './hh/plugin/test-consumer/esm');
});

test('an installation root installs in itself', () => {
  assert.equal(status('/ws/hh/package.json').installationRoot, './hh');
  assert.equal(status('/ws').installationRoot, '.');
  assert.equal(status('/ws').path, '.');
});

test('a published package that is not a member has no installation root', () => {
  assert.equal(status('/ws/fam/v1/pkg/src/a.sol').installationRoot, undefined);
});

test('a non-package folder belongs to the package that holds it', () => {
  const result = status('/ws/fam/v2/pkg/ts/other.ts');
  assert.equal(result.package, './fam/v2/pkg');
  assert.equal(result.kind, 'published');
});

test('a path of a previous generation is frozen, R-04 and NR-27', () => {
  for (const path of ['/ws/fam/v1', '/ws/fam/v1/test/a.ts', '/ws/fam/v1/pkg/src/a.sol']) {
    const result = status(path);
    assert.equal(result.status, 'frozen', path);
    assert.match(result.reasons[0] ?? '', /previous generation of fam/);
    assert.match(result.reasons[0] ?? '', /R-04, NR-27/);
  }
});

test('the current generation is editable', () => {
  assert.equal(status('/ws/fam/v2/test/a.ts').status, 'editable');
});

test('a file under a pinned vendored folder is vendored from upstream', () => {
  const result = status('/ws/fam/v2/pkg/src/contracts/sub/A.sol');
  assert.equal(result.status, 'vendored');
  assert.match(result.reasons[0] ?? '', /https:\/\/github\.com\/example\/upstream v1\.2\.3 contracts/);
  assert.match(result.reasons[0] ?? '', /bump vendored/);
});

test('a listed file of a local vendored copy names its source', () => {
  const result = status('/ws/fam/v2/pkg/ts/copied.ts');
  assert.equal(result.status, 'vendored');
  assert.match(result.reasons[0] ?? '', /\.\/shared\/src\/copied\.ts/);
  assert.match(result.reasons[0] ?? '', /sync vendored/);
});

test('a file beside the listed files of a vendored copy is editable', () => {
  assert.equal(status('/ws/fam/v2/pkg/ts/other.ts').status, 'editable');
});

test('the folder that holds a vendored folder is not itself vendored, and names what it contains', () => {
  const result = status('/ws/fam/v2/pkg/src');
  assert.equal(result.status, 'editable');
  assert.equal(result.contains.length, 1);
  assert.match(result.contains[0] ?? '', /^\.\/fam\/v2\/pkg\/src\/contracts is vendored from /);
});

test('a folder names each listed vendored file below it, and nothing for a file', () => {
  assert.equal(status('/ws/fam/v2/pkg/ts').contains.length, 1);
  assert.match(status('/ws/fam/v2/pkg/ts').contains[0] ?? '', /copied\.ts is a copy of/);
  assert.deepEqual(status('/ws/fam/v2/pkg/ts/copied.ts').contains, []);
});

test('the workspace root contains every frozen and vendored path, sorted', () => {
  const contains = status('/ws').contains;
  assert.equal(contains.length, 3);
  assert.match(contains[0] ?? '', /^\.\/fam\/v1 is the previous generation of fam/);
  assert.match(contains[1] ?? '', /^\.\/fam\/v2\/pkg\/src\/contracts is vendored/);
  assert.match(contains[2] ?? '', /^\.\/fam\/v2\/pkg\/ts\/copied\.ts is a copy/);
});

test('a vendored path of a previous generation is frozen first, then vendored', () => {
  const manifest = structuredClone(MANIFEST) as unknown as { packages: Record<string, Record<string, unknown>> };
  manifest.packages['./fam/v1/pkg'] = {
    kind: 'published',
    member: false,
    vendored: [{ relPath: './src/contracts', source: PINNED }],
  };
  const result = pathStatus({
    workspaceRoot: ROOT,
    toolRoot: TOOL_ROOT,
    manifest: manifest as unknown as NpmManifest,
    path: '/ws/fam/v1/pkg/src/contracts/A.sol',
  });
  assert.equal(result.status, 'frozen');
  assert.equal(result.reasons.length, 2);
  assert.match(result.reasons[1] ?? '', /vendored from/);
});

test('a folder of inventory.exclude and the validator are outside the manifest, TOPOR-01.1', () => {
  for (const path of ['/ws/excluded/a.ts', '/ws/validator/fhevm-npm.ts']) {
    const result = status(path);
    assert.equal(result.status, 'outside-manifest', path);
    assert.equal(result.package, undefined);
    assert.match(result.reasons[0] ?? '', /TOPOR-01\.1/);
  }
});

test('a path outside the workspace root is refused', () => {
  assert.throws(() => status('/elsewhere/a.ts'), /outside the workspace root/);
  assert.throws(() => status('/wsx/a.ts'), /outside the workspace root/);
});

type Run = { readonly status: number | null; readonly stdout: string; readonly stderr: string };

function cli(args: readonly string[]): Run {
  const result = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const WORKSPACE_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const REAL_MANIFEST = JSON.parse(readFileSync(join(WORKSPACE_ROOT, 'npm-manifest.json'), 'utf8')) as {
  generations?: Record<string, { previous: string }>;
};

test('path-status exits 0 on an editable path and prints one field per line', () => {
  const run = cli(['path-status', join(WORKSPACE_ROOT, 'fhevm-npm', 'fhevm-npm.ts')]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /^path: \.\/fhevm-npm\/fhevm-npm\.ts$/m);
  assert.match(run.stdout, /^status: outside-manifest$/m);
});

test('path-status exits 1 on a previous generation of the repository', (context) => {
  const previous = Object.values(REAL_MANIFEST.generations ?? {})[0]?.previous;
  if (previous === undefined) {
    context.skip('the manifest names no previous generation');
    return;
  }
  const run = cli(['path-status', join(WORKSPACE_ROOT, previous, 'package.json')]);
  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stdout, /^status: frozen$/m);
  assert.match(run.stdout, /^reason: \S+ is the previous generation of /m);
});

test('path-status exits 2 on a path outside the workspace root', () => {
  const run = cli(['path-status', '/']);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /outside the workspace root/);
});
