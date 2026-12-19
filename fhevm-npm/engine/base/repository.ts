import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';

export function gitRepositoryRoot(path: string): string {
  return execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
}

/**
 * Every file that git sees under `path`, tracked or untracked and not ignored, as written on disk. `-z` keeps each
 * path raw: without it, git quotes a path with a non-ASCII character, a `"`, a `\` or a control character, and the
 * quoted form names no file.
 */
export function gitVisibleFiles(path: string): readonly string[] {
  const args: readonly string[] = [
    '-C',
    path,
    '-c',
    'core.quotePath=false',
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    '.',
  ];
  return execFileSync('git', args, {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
}

export type RepositoryPathInput = {
  readonly repositoryRoot: string;
  readonly path: string;
};

/**
 * The path of `path` from the repository root, with `/` separators, for a pathspec of a git command run from that
 * root: an empty string for the root itself. git gives the root with its symlinks resolved, as `/private/var/…` for
 * `/var/…` on macOS, so an existing `path` has its symlinks resolved too before the two are compared.
 */
export function repositoryPath(input: RepositoryPathInput): string {
  const path = existsSync(input.path) ? realpathSync(input.path) : resolve(input.path);

  return relative(input.repositoryRoot, path).split(sep).join('/');
}
