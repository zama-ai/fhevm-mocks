import { execFileSync } from 'node:child_process';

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
