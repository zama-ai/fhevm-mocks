import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import type { NpmManifest } from '../manifest.ts';
import { listVendored } from '../base/list-vendored.ts';
import { vendoredDigest } from '../base/vendored-digest.ts';

const CLI: string = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));
const WORKSPACE: string = join(import.meta.dirname, '..', '..', '..');
const PIN: RegExp = /https:\/\/github\.com\/zama-ai\/fhevm@v\d+\.\d+\.\d+ [0-9a-f]{40}/;

type Run = {
  readonly status: number | null;
  readonly lines: readonly string[];
};

/** Runs `list-vendored` on the repository's own workspace. */
function cli(args: readonly string[]): Run {
  const result = spawnSync(process.execPath, [CLI, '--root', WORKSPACE, 'list-vendored', ...args], {
    encoding: 'utf8',
  });

  return { status: result.status, lines: result.stdout.split('\n').filter((line) => line !== '') };
}

test('list-vendored prints one line per vendored copy: kind, source, owner and writer', () => {
  const run = cli([]);
  const local = run.lines.find((line) => line.startsWith('./host-contracts-cleartext/v14/pkg/ts: '));
  const pinned = run.lines.find((line) => line.startsWith('./host-contracts-cleartext/v14/pkg/src/contracts: '));

  assert.equal(run.status, 0);
  assert.equal(
    local,
    './host-contracts-cleartext/v14/pkg/ts: local; source ./common-vendored/src; ' +
      'files cleartext-config.ts (from cleartext-config-v14.ts); owner ./host-contracts-cleartext/v14; ' +
      'writer ./fhevm-npm-cli sync vendored --local',
  );
  assert.match(pinned ?? '', new RegExp(`: pinned; source ${PIN.source} host-contracts/contracts; deployed `));
  assert.match(pinned ?? '', /; owner \.\/host-contracts-cleartext\/v14; /);
  assert.match(pinned ?? '', /; writer \.\/fhevm-npm-cli bump vendored \.\/host-contracts-cleartext\/v14 --tag <tag>$/);
});

test('list-vendored --pinned and --local each print only their kind', () => {
  const pinned = cli(['--pinned']);
  const local = cli(['--local']);

  assert.ok(pinned.lines.length > 0 && pinned.lines.every((line) => line.includes(': pinned; ')));
  assert.ok(local.lines.length > 0 && local.lines.every((line) => line.includes(': local; ')));
  assert.equal(pinned.lines.length + local.lines.length, cli([]).lines.length);
});

test('list-vendored --pins prints the generation, pin and digest state of each pinned copy', () => {
  const run = cli(['--pins']);

  assert.equal(run.status, 0);
  assert.equal(run.lines.length, cli(['--pinned']).lines.length);
  assert.match(
    run.lines.find((line) => line.startsWith('./host-contracts-cleartext/v14/internal/zama-config: ')) ?? '',
    new RegExp(`: generation \\./host-contracts-cleartext/v14 \\(current\\); pin ${PIN.source}; digest matches$`),
  );
});

test('list-vendored --pins tells a copy that differs from its recorded digest from a missing one', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-list-vendored-'));
  try {
    mkdirSync(join(root, 'a', 'copy'), { recursive: true });
    writeFileSync(join(root, 'a', 'copy', 'A.sol'), 'contract A {}\n');
    const recorded = vendoredDigest(join(root, 'a', 'copy'));
    writeFileSync(join(root, 'a', 'copy', 'A.sol'), 'contract A { }\n');
    const pin = {
      repository: 'https://github.com/example/upstream',
      tag: 'v1.0.0',
      commit: '0'.repeat(40),
      from: 'contracts',
      digest: recorded,
    };
    const manifest = {
      packages: {
        './a': { kind: 'dev', vendored: [{ relPath: './copy', source: pin, reason: 'source-commit' }] },
        './b': { kind: 'dev', vendored: [{ relPath: './copy', source: pin, reason: 'source-commit' }] },
      },
    } as unknown as NpmManifest;

    assert.deepEqual(listVendored({ workspaceRoot: root, manifest, pinned: false, local: false, pins: true }), [
      './a/copy: generation none; pin https://github.com/example/upstream@v1.0.0 ' +
        `${'0'.repeat(40)}; digest differs`,
      './b/copy: generation none; pin https://github.com/example/upstream@v1.0.0 ' +
        `${'0'.repeat(40)}; digest missing`,
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('list-vendored names a pin without tag by its commit, and its writer takes --commit (VENDD-03)', () => {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-list-vendored-'));
  try {
    mkdirSync(join(root, 'a', 'copy'), { recursive: true });
    writeFileSync(join(root, 'a', 'copy', 'A.sol'), 'contract A {}\n');
    const pin = {
      repository: 'https://github.com/example/upstream',
      commit: '0'.repeat(40),
      from: 'contracts',
      digest: vendoredDigest(join(root, 'a', 'copy')),
    };
    const manifest = {
      packages: {
        './a': { kind: 'dev', vendored: [{ relPath: './copy', source: pin, reason: 'source-commit' }] },
      },
    } as unknown as NpmManifest;

    assert.deepEqual(listVendored({ workspaceRoot: root, manifest, pinned: false, local: false, pins: true }), [
      `./a/copy: generation none; pin https://github.com/example/upstream ${'0'.repeat(40)}; digest matches`,
    ]);
    assert.deepEqual(listVendored({ workspaceRoot: root, manifest, pinned: false, local: false, pins: false }), [
      `./a/copy: pinned; source https://github.com/example/upstream ${'0'.repeat(40)} contracts; owner ./a; ` +
        'writer ./fhevm-npm-cli bump vendored ./a --commit <sha>',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('list-vendored --reasons prints, per copy, its entry, the package that ships its source, and its reason', () => {
  const pin = { repository: 'https://github.com/example/upstream', commit: '0'.repeat(40), from: 'contracts' };
  const manifest = {
    packages: {
      './common': { kind: 'shared-helper', name: '@example/common', private: true },
      './pub': {
        kind: 'published',
        vendored: [{ relPath: './copy', source: './common/src', files: ['a.ts'], reason: 'dev-package' }],
      },
      './dev': {
        kind: 'dev',
        vendored: [
          { relPath: './copy', source: './common/src', files: ['a.ts'], reason: 'dev-package' },
          { relPath: './pinned', source: pin, reason: 'source-commit' },
        ],
      },
    },
  } as unknown as NpmManifest;

  assert.deepEqual(
    listVendored({ workspaceRoot: '.', manifest, pinned: false, local: false, pins: false, reasons: true }),
    [
      './dev/copy: entry ./dev kind dev; shipped by ./common (@example/common) kind shared-helper; ' +
        'reason dev-package',
      './dev/pinned: entry ./dev kind dev; shipped by none in npm-manifest.json; reason source-commit',
      './pub/copy: entry ./pub kind published; shipped by ./common (@example/common) kind shared-helper; ' +
        'reason dev-package',
    ],
  );
});

test('list-vendored --reasons prints one line per vendored copy of the workspace', () => {
  const run = cli(['--reasons']);

  assert.equal(run.status, 0);
  assert.equal(run.lines.length, cli([]).lines.length);
  assert.ok(
    run.lines.includes(
      './hardhat/v3/plugin/pkg/src/internal/vendored: entry ./hardhat/v3/plugin/pkg kind published; ' +
        'shipped by ./common-vendored (@fhevm/sdk-vendored-dev) kind shared-helper; reason dev-package',
    ),
  );
});

test('VENDI-20: list-vendored prints no writer for copies under a previous generation, and bump vendored refuses it', () => {
  const run = cli([]);
  const v13Lines = run.lines.filter((line) => line.startsWith('./host-contracts-cleartext/v13/'));
  assert.ok(v13Lines.length > 0);
  for (const line of v13Lines) {
    assert.ok(!line.includes('; writer '), `frozen previous-generation copy must have no writer: ${line}`);
  }

  const bump = spawnSync(
    process.execPath,
    [CLI, '--root', WORKSPACE, 'bump', 'vendored', './host-contracts-cleartext/v13', '--tag', 'v0.13.0'],
    { encoding: 'utf8' },
  );
  assert.notEqual(bump.status, 0);
  assert.match(bump.stderr, /frozen previous generation/);
});
