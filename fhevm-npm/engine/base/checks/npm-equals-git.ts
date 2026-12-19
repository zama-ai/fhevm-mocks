// `check distribution npm-equals-git <key>` (DISTR-07): an npm-published entry that also goes to Git as a `tree` or to
// Soldeer puts the same files, with the same bytes, on npm as there. The npm side is the tarball `publish pack` makes;
// the Git side is the entry's tracked files at the checked-out commit, read with `git archive` so that no ignore file
// of the working tree applies. Path by path, then byte by byte.

import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { publishPack } from '../publish-pack.ts';

const RULE = 'DISTR-07';
const SUB_RULE = 'DISTR-07.1';

/** Files by path relative to the entry's folder, `/` separated. */
export type FileSet = ReadonlyMap<string, Buffer>;

export type NpmEqualsGitInspection = {
  readonly violations: readonly Violation[];
  /** Why the check could not decide for an entry: no commit, a pack that failed. */
  readonly undecided: readonly string[];
  /** The entries compared, for the output. */
  readonly compared: readonly string[];
};

/** DISTR-07's scope: npm-published (`release: here`) and a `tree` Git copy or a Soldeer copy. */
export function inNpmEqualsGitScope(manifest: NpmManifest, key: string): boolean {
  const distribution = manifest.packages[key]?.distribution;
  if (distribution?.npm?.release !== 'here') return false;
  return distribution.git?.content.kind === 'tree' || distribution.soldeer !== undefined;
}

/** Every key in DISTR-07's scope, sorted. */
export function npmEqualsGitKeys(manifest: NpmManifest): readonly string[] {
  return Object.keys(manifest.packages)
    .filter((key) => inNpmEqualsGitScope(manifest, key))
    .sort();
}

/** The findings of one entry: a path on one side only, or a path whose bytes differ. */
export function compareFileSets(key: string, git: FileSet, npm: FileSet): readonly Violation[] {
  const violation = (message: string): Violation => ({
    rule: RULE,
    subRule: SUB_RULE,
    packageKey: key,
    message: `${SUB_RULE}: ${message}`,
  });
  const paths = [...new Set([...git.keys(), ...npm.keys()])].sort();
  return paths.flatMap((path): Violation[] => {
    const tracked = git.get(path);
    const packed = npm.get(path);
    if (packed === undefined) return [violation(`${path} is tracked in Git but npm does not publish it`)];
    if (tracked === undefined) return [violation(`${path} is published to npm but not tracked in Git`)];
    return tracked.equals(packed) ? [] : [violation(`${path} differs: npm publishes other bytes than Git tracks`)];
  });
}

/** Every regular file below a directory, by `/`-separated relative path. */
function readTree(directory: string): FileSet {
  const files = new Map<string, Buffer>();
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile()) files.set(relative(directory, path).split('\\').join('/'), readFileSync(path));
    }
  };
  visit(directory);
  return files;
}

/** The entry's tracked files at `commit`, through `git archive`: what a Git or Soldeer copy receives. */
export function gitFileSet(workspaceRoot: string, key: string, commit = 'HEAD'): FileSet {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-equals-git-'));
  try {
    const archive = join(scratch, 'git.tar');
    execFileSync('git', ['archive', '--output', archive, `${commit}:${key.replace(/^\.\//, '')}`], {
      cwd: workspaceRoot,
      stdio: 'pipe',
    });
    const out = join(scratch, 'tree');
    mkdirSync(out);
    execFileSync('tar', ['-xf', archive, '-C', out], { stdio: 'pipe' });
    return readTree(out);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The files of the tarball `publish pack` makes for the entry, `package/` stripped. */
export function npmFileSet(workspaceRoot: string, manifest: NpmManifest, key: string): FileSet {
  const scratch = mkdtempSync(join(tmpdir(), 'fhevm-npm-equals-git-'));
  try {
    const tarball = publishPack(workspaceRoot, manifest, key, { outDir: join(scratch, 'tarballs') });
    const out = join(scratch, 'npm');
    mkdirSync(out);
    execFileSync('tar', ['-xzf', tarball, '-C', out], { stdio: 'pipe' });
    return readTree(join(out, 'package'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export type NpmEqualsGitSources = {
  readonly git: (key: string) => FileSet;
  readonly npm: (key: string) => FileSet;
};

/**
 * Judges the given keys, or every key in scope. A key out of scope is a finding of its own kind: the caller named an
 * entry DISTR-07 does not cover, which is not decided rather than passed.
 */
export function inspectNpmEqualsGit(
  workspaceRoot: string,
  manifest: NpmManifest,
  keys?: readonly string[],
  sources: NpmEqualsGitSources = {
    git: (key) => gitFileSet(workspaceRoot, key),
    npm: (key) => npmFileSet(workspaceRoot, manifest, key),
  },
): NpmEqualsGitInspection {
  const violations: Violation[] = [];
  const undecided: string[] = [];
  const compared: string[] = [];
  // A key with or without its leading ./, as publish pack takes it.
  for (const key of (keys ?? npmEqualsGitKeys(manifest)).map((given) =>
    given.startsWith('./') ? given : `./${given.replace(/^\/+/, '')}`,
  )) {
    if (!inNpmEqualsGitScope(manifest, key)) {
      undecided.push(
        `${key} is not in DISTR-07's scope: not npm-published, or no tree Git copy and no Soldeer copy (in scope: ${npmEqualsGitKeys(manifest).join(', ') || 'none'})`,
      );
      continue;
    }
    let git: FileSet;
    let npm: FileSet;
    try {
      git = sources.git(key);
      npm = sources.npm(key);
    } catch (error) {
      undecided.push(`${key}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    violations.push(...compareFileSets(key, git, npm));
    compared.push(`${key}: ${String(npm.size)} file(s) on npm, ${String(git.size)} tracked`);
  }
  return { violations, undecided, compared };
}
