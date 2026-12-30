import { execFileSync } from 'node:child_process';

export function gitRepositoryRoot(path: string): string {
  return execFileSync('git', ['-C', path, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
}

export function gitVisibleFiles(path: string): readonly string[] {
  // -z: without it, git writes a name that is not plain ASCII between quotes, and no such file exists.
  return execFileSync('git', ['-C', path, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);
}
