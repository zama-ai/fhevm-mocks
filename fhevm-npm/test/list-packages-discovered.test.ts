import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../fhevm-npm.ts', import.meta.url));

const MANIFEST = {
  $schema: './fhevm-npm/schemas/npm-manifest.schema.json',
  foundry: {
    version: '1.5.1-stable',
  },
  inventory: {
    exclude: ['./excluded'],
  },
  packageJson: {
    published: {
      required: ['name'],
      excluded: ['private'],
    },
  },
  packages: {
    '.': {
      kind: 'workspace-root',
      type: 'esm',
      browser: false,
      name: 'workspace',
      private: true,
      member: false,
    },
    './standalone': {
      kind: 'standalone',
      type: 'esm',
      browser: false,
      name: 'consumer',
      member: false,
    },
  },
};

function writePackageJson(folder: string): void {
  mkdirSync(folder, {
    recursive: true,
  });
  writeFileSync(join(folder, 'package.json'), '{}\n');
}

type Run = {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

function listPackages(args: readonly string[]): Run {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
  });
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

/**
 * A workspace where git sees `.`, `./tracked` (missing from the manifest) and `./excluded`, and ignores the
 * folder of the `standalone` entry.
 */
function workspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-list-discovered-'));
  execFileSync('git', ['init', '--quiet', root]);
  writeFileSync(join(root, 'npm-manifest.json'), `${JSON.stringify(MANIFEST, undefined, 2)}\n`);
  writePackageJson(root);
  writePackageJson(join(root, 'tracked'));
  writePackageJson(join(root, 'excluded'));
  writePackageJson(join(root, 'standalone'));
  writeFileSync(join(root, '.gitignore'), 'standalone/\n');
  return root;
}

test('list-packages --discovered prints the keys of the package.json files git sees, one per line', () => {
  const root = workspace();
  try {
    const run = listPackages(['--root', root, 'list-packages', '--discovered']);

    assert.equal(run.stderr, '');
    assert.equal(run.status, 0);
    assert.equal(run.stdout, '.\n./standalone\n./tracked\n');
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});

test('list-packages without --discovered still prints the entries of the manifest, with their kind', () => {
  const root = workspace();
  try {
    const run = listPackages(['--root', root, 'list-packages']);

    assert.equal(run.status, 0);
    assert.match(run.stdout, /^\.\s+workspace-root\n\.\/standalone\s+standalone\n$/);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});
