// The releases of a package (VERSD-04), read from the tags of the repository that holds the workspace root.

import { execFileSync } from 'node:child_process';

export type GitRunner = (args: readonly string[], cwd: string) => string;

export const runGit: GitRunner = (args, cwd) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** A release tag: `vX.Y.Z`, no prerelease part. */
const RELEASE_TAG = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** Why the tags cannot be read (no git, a shallow clone, no `v*` tag), or undefined when they can. */
export function tagsNotFetched(workspaceRoot: string, git: GitRunner = runGit): string | undefined {
  let shallow: string;
  try {
    shallow = git(['rev-parse', '--is-shallow-repository'], workspaceRoot).trim();
  } catch {
    return 'the workspace root is not in a git repository';
  }
  if (shallow === 'true') return 'the clone is shallow';
  if (git(['tag', '-l', 'v*'], workspaceRoot).trim() === '') return 'the repository holds no v* tag';
  return undefined;
}

/**
 * The releases of the package at `key` (VERSD-04), as versions `X.Y.Z`: each release tag `vX.Y.Z` at which the
 * package's `package.json` says `X.Y.Z`. With `reachable`, only the tags `HEAD` reaches; `line` keeps the tags of one
 * `X.Y`.
 */
export function releasesOf(
  workspaceRoot: string,
  key: string,
  options: { readonly reachable?: boolean; readonly line?: string; readonly git?: GitRunner } = {},
): readonly string[] {
  const git = options.git ?? runGit;
  const prefix = git(['rev-parse', '--show-prefix'], workspaceRoot).trim();
  const path = `${prefix}${key === '.' ? '' : `${key.slice('./'.length)}/`}package.json`;
  const pattern = options.line === undefined ? 'v*' : `v${options.line}.*`;
  const tags = git(['tag', '-l', ...(options.reachable === true ? ['--merged', 'HEAD'] : []), pattern], workspaceRoot)
    .split('\n')
    .filter((tag) => RELEASE_TAG.test(tag));
  return tags.flatMap((tag) => {
    let text: string;
    try {
      text = git(['show', `${tag}:${path}`], workspaceRoot);
    } catch {
      return [];
    }
    const version = (JSON.parse(text) as { version?: unknown }).version;
    return version === tag.slice(1) ? [version] : [];
  });
}
