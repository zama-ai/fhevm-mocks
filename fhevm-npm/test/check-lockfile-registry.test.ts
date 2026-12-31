import type { Violation } from '../base/diagnostics.ts';
import type { NpmManifest } from '../manifest.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validateLockfileRegistry } from '../base/checks/lockfile-registry.ts';
import { checkLockfiles } from '../commands/check-lockfiles.ts';
import { defined } from '../base/defined.ts';

type LockfileInput = Readonly<Record<string, string | undefined>>;

/**
 * A lockfile whose `packages` hold one entry per path, with the given `resolved`.
 */
function _lockfile(resolvedByPath: LockfileInput): unknown {
  return {
    lockfileVersion: 3,
    packages: Object.fromEntries(
      Object.entries(resolvedByPath).map(([path, resolved]: [string, string | undefined]) => [
        path,
        resolved === undefined
          ? {}
          : {
              resolved,
            },
      ]),
    ),
  };
}

function _validate(resolvedByPath: LockfileInput): readonly Violation[] {
  return validateLockfileRegistry([
    {
      key: './package-lock.json',
      lockfile: _lockfile(resolvedByPath),
    },
  ]);
}

void test('the npm registry, local paths, file: and git+ URLs pass', () => {
  assert.deepEqual(
    _validate({
      '': undefined,
      'node_modules/viem': 'https://registry.npmjs.org/viem/-/viem-2.55.19.tgz',
      'plugin/pkg': '../plugin/pkg',
      'node_modules/@fhevm/forge': 'file:../pkg',
      'node_modules/forge-std':
        'git+ssh://git@github.com/foundry-rs/forge-std.git#8e40513d678f392f398620b3ef2b418648b33e89',
    }),
    [],
  );
});

void test('the Socket firewall proxy fails', () => {
  const violations = _validate({
    'node_modules/@fhevm/sdk': 'https://zama.firewall.socket.dev/npm/@fhevm/sdk/-/sdk-0.14.9.tgz',
  });

  assert.equal(violations.length, 1);
  assert.equal(defined(violations[0]).rule, 'NR-113');
  assert.match(
    defined(violations[0]).message,
    /node_modules\/@fhevm\/sdk https:\/\/zama\.firewall\.socket\.dev\/npm\//,
  );
});

void test('another registry, plain http, and a lookalike host fail', () => {
  for (const resolved of [
    'https://registry.yarnpkg.com/viem/-/viem-2.55.19.tgz',
    'http://registry.npmjs.org/viem/-/viem-2.55.19.tgz',
    'https://registry.npmjs.org.evil.example/viem/-/viem-2.55.19.tgz',
  ]) {
    assert.equal(
      _validate({
        'node_modules/viem': resolved,
      }).length,
      1,
      resolved,
    );
  }
});

void test('one violation per lockfile, naming five entries and the count of the rest', () => {
  const entries: Record<string, string> = {};

  for (let index = 0; index < 7; index++) {
    entries[`node_modules/p${String(index)}`] = `https://zama.firewall.socket.dev/npm/p${String(index)}/-/p-1.0.0.tgz`;
  }

  const violations = _validate(entries);

  assert.equal(violations.length, 1);
  assert.match(defined(violations[0]).message, /^7 package\(s\) resolved outside/);
  assert.match(defined(violations[0]).message, /; and 2 more\./);
});

////////////////////////////////////////////////////////////////////////////////
// The command: which lockfiles it reads
////////////////////////////////////////////////////////////////////////////////

/** A manifest without packages: the only lockfiles the command can find are the ones git lists. */
const NO_PACKAGES = {
  packages: {},
} as unknown as NpmManifest;

type WorkspaceInput = {
  readonly git: boolean;
};

/**
 * A workspace whose only lockfile, tools/package-lock.json, belongs to no package of the manifest and resolves
 * a package from the firewall proxy. Removed by the caller.
 */
function _workspaceWithProxyLockfile(input: WorkspaceInput): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-lockfiles-'));

  mkdirSync(join(root, 'tools'));
  writeFileSync(
    join(root, 'tools', 'package-lock.json'),
    JSON.stringify(
      _lockfile({
        'node_modules/a': 'https://zama.firewall.socket.dev/npm/a/-/a-1.0.0.tgz',
      }),
    ),
  );

  if (input.git) {
    const result = spawnSync('git', ['init', '--quiet'], {
      cwd: root,
    });

    assert.equal(result.status, 0, 'git init');
  }

  return root;
}

void test('command: a lockfile of no package, that git would track, is read', () => {
  const root = _workspaceWithProxyLockfile({
    git: true,
  });

  try {
    const report = checkLockfiles({
      workspaceRoot: root,
      manifest: NO_PACKAGES,
    });

    assert.deepEqual(
      report.violations.map((violation: Violation) => `${violation.rule} ${violation.packageKey}`),
      ['NR-113 ./tools/package-lock.json'],
    );
    assert.deepEqual(report.notes, []);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

void test('command: outside a git repository, a note says which lockfiles were not read', () => {
  const root = _workspaceWithProxyLockfile({
    git: false,
  });

  try {
    const report = checkLockfiles({
      workspaceRoot: root,
      manifest: NO_PACKAGES,
    });

    assert.deepEqual(report.violations, []);
    assert.match(report.notes?.join('\n') ?? '', /git could not list the lockfiles/);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});
