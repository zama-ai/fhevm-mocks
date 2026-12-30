import type { NpmManifest } from '../manifest.ts';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { listOwnedSourceFiles } from '../base/paths.ts';

/**
 * A git repository holding the given files, each with a one-line body.
 */
function _repositoryWith(files: readonly string[]): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'owned-sources-')));
  execFileSync('git', ['init', '-q'], { cwd: root });
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), 'export {};\n');
  }
  return root;
}

test('the sources a package owns leave out the trees of inventory.exclude, present or not', () => {
  const root = _repositoryWith([
    'owner/package.json',
    'owner/src/a.ts',
    'owner/site/package.json',
    'owner/site/vocs.config.ts',
    'owner/site/dist/server/index.js',
  ]);
  const manifest = {
    packages: {
      './owner': {
        kind: 'dev',
        name: '@scope/owner-dev',
        private: true,
        member: true,
      },
    },
    inventory: { exclude: ['./owner/site', './owner/deleted-one-day'] },
  } as unknown as NpmManifest;

  try {
    const files = listOwnedSourceFiles(root, './owner', manifest).map((file: string) => relative(root, file));

    assert.deepEqual(files, ['owner/src/a.ts']);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
});
