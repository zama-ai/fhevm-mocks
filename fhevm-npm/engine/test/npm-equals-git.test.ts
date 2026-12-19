import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import {
  type FileSet,
  type NpmEqualsGitInspection,
  gitFileSet,
  inspectNpmEqualsGit,
  npmEqualsGitKeys,
  npmFileSet,
} from '../base/checks/npm-equals-git.ts';
import { loadNpmManifest } from '../manifest.ts';

// DISTR-07: an npm-published entry with a tree Git copy or a Soldeer copy puts the same files, with the same bytes, on
// npm as there. Each mutant changes one side of the real comparison: the tarball publish pack makes, or the tracked
// files at HEAD.

const WORKSPACE_ROOT = join(import.meta.dirname, '..', '..', '..');
const MANIFEST = loadNpmManifest(join(WORKSPACE_ROOT, 'npm-manifest.json'));
const FORGE = './foundry/forge-fhevm-std/pkg';

// Both sides are read once: publish pack and git archive take seconds.
const REAL_GIT = gitFileSet(WORKSPACE_ROOT, FORGE);
const REAL_NPM = npmFileSet(WORKSPACE_ROOT, MANIFEST, FORGE);

function inspect(edit: {
  git?: (files: FileSet) => FileSet;
  npm?: (files: FileSet) => FileSet;
}): NpmEqualsGitInspection {
  return inspectNpmEqualsGit(WORKSPACE_ROOT, MANIFEST, [FORGE], {
    git: () => (edit.git ?? ((files) => files))(REAL_GIT),
    npm: () => (edit.npm ?? ((files) => files))(REAL_NPM),
  });
}

function lines(result: NpmEqualsGitInspection): readonly string[] {
  return result.violations.map((violation) => `${violation.packageKey}: ${violation.message}`);
}

function withFile(files: FileSet, path: string, bytes: Buffer | undefined): FileSet {
  const copy = new Map(files);
  if (bytes === undefined) copy.delete(path);
  else copy.set(path, bytes);
  return copy;
}

test('DISTR-07 scope: forge-fhevm-std only, the one npm-published entry with a tree Git copy or Soldeer', () => {
  assert.deepEqual(npmEqualsGitKeys(MANIFEST), [FORGE]);
});

test('DISTR-07 holds on the real tree: publish pack makes exactly the tracked files of forge-fhevm-std', () => {
  const result = inspectNpmEqualsGit(WORKSPACE_ROOT, MANIFEST, [FORGE], { git: () => REAL_GIT, npm: () => REAL_NPM });
  assert.deepEqual(lines(result), []);
  assert.deepEqual(result.undecided, []);
  assert.ok(
    REAL_NPM.size > 0 && REAL_NPM.size === REAL_GIT.size,
    `${String(REAL_NPM.size)} vs ${String(REAL_GIT.size)}`,
  );
});

test('DISTR-07.1: a tracked file npm leaves out (files does not keep it) is a finding', () => {
  assert.deepEqual(lines(inspect({ npm: (files) => withFile(files, 'README.md', undefined) })), [
    `${FORGE}: DISTR-07.1: README.md is tracked in Git but npm does not publish it`,
  ]);
});

test('DISTR-07.1: a file npm publishes that Git does not track (an untracked build output) is a finding', () => {
  assert.deepEqual(lines(inspect({ npm: (files) => withFile(files, 'out/Leftover.json', Buffer.from('{}\n')) })), [
    `${FORGE}: DISTR-07.1: out/Leftover.json is published to npm but not tracked in Git`,
  ]);
});

test('DISTR-07.1: a tracked package.json not in the format publish pack writes differs byte by byte', () => {
  const tracked = REAL_GIT.get('package.json');
  assert.ok(tracked !== undefined);
  const reformatted = Buffer.from(`${JSON.stringify(JSON.parse(tracked.toString('utf8')), null, 4)}\n`);
  assert.deepEqual(lines(inspect({ git: (files) => withFile(files, 'package.json', reformatted) })), [
    `${FORGE}: DISTR-07.1: package.json differs: npm publishes other bytes than Git tracks`,
  ]);
});

test('a key without its leading ./, as the Soldeer workflow writes it, names the same entry', () => {
  const result = inspectNpmEqualsGit(WORKSPACE_ROOT, MANIFEST, [FORGE.slice(2)], {
    git: () => REAL_GIT,
    npm: () => REAL_NPM,
  });
  assert.deepEqual(result.undecided, []);
  assert.equal(result.compared.length, 1);
});

test('an entry out of DISTR-07 scope, or a side that cannot be read, is not decided, never passed', () => {
  const outOfScope = inspectNpmEqualsGit(WORKSPACE_ROOT, MANIFEST, ['./hardhat/v3/plugin/pkg']);
  assert.match(outOfScope.undecided[0] ?? '', /not in DISTR-07's scope/);
  assert.deepEqual(outOfScope.violations, []);
  const unreadable = inspectNpmEqualsGit(WORKSPACE_ROOT, MANIFEST, [FORGE], {
    git: () => {
      throw new Error('no commit');
    },
    npm: () => REAL_NPM,
  });
  assert.deepEqual(unreadable.undecided, [`${FORGE}: no commit`]);
});
