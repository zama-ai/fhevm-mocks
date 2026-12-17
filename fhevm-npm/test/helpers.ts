import type { LoadedPackage, PackageJson } from '../base/npm.ts';
import type { NpmManifest, NpmManifestEntry } from '../manifest.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { consumerModuleKinds } from '../base/module-kind.ts';
import { parseNpmManifest } from '../manifest.ts';

type TestManifestEntry = Omit<NpmManifestEntry, 'type' | 'browser'> &
  Partial<Pick<NpmManifestEntry, 'type' | 'browser'>>;

/** A `distribution` that this branch releases to npm (DISTD-04, npm-published). */
export const NPM_DISTRIBUTION = { npm: { release: 'here', since: '0.0.1' } } as const;

/** A Git-only `distribution` (DISTD-05): a two-way destination with nothing released yet. */
export const GIT_ONLY_DISTRIBUTION = {
  git: {
    repository: 'https://github.com/example/template',
    content: { kind: 'rendered' },
    history: { layout: 'main', since: null },
    sync: { mode: 'two-way', base: null, baseSource: null },
  },
} as const;

export function loadedPackage(key: string, inventory: TestManifestEntry, packageJson: PackageJson): LoadedPackage {
  const moduleKinds = consumerModuleKinds(packageJson);
  return {
    key,
    directory: `/workspace/${key === '.' ? '' : key.slice(2)}`,
    inventory: {
      type: moduleKinds.length === 2 ? 'dual' : (moduleKinds[0] ?? 'cjs'),
      browser: false,
      ...inventory,
    },
    packageJson,
  };
}

export function parseTestNpmManifest(
  value: Record<string, unknown> & { readonly packages: Readonly<Record<string, Record<string, unknown>>> },
): NpmManifest {
  return parseNpmManifest({
    ...value,
    packages: Object.fromEntries(
      Object.entries(value.packages).map(([key, entry]) => [key, { type: 'esm', browser: false, ...entry }]),
    ),
  });
}

export type WorkspaceFileInput = {
  readonly workspace: string;
  readonly path: string;
  readonly text: string;
};

/**
 * Writes a file at a workspace path, creating its folders.
 */
export function writeWorkspaceFile(input: WorkspaceFileInput): void {
  const file = join(input.workspace, input.path);
  mkdirSync(dirname(file), { recursive: true });

  writeFileSync(file, input.text);
}

export type CommitAllInput = {
  readonly repository: string;
  readonly message: string;
};

/**
 * Commits every file of a repository, after `git init` the first time.
 */
export function commitAll(input: CommitAllInput): void {
  if (!existsSync(join(input.repository, '.git'))) execFileSync('git', ['init', '--quiet', input.repository]);

  execFileSync('git', ['-C', input.repository, 'add', '-A']);
  execFileSync('git', [
    '-C',
    input.repository,
    '-c',
    'user.email=test@example.com',
    '-c',
    'user.name=test',
    'commit',
    '--quiet',
    '-m',
    input.message,
  ]);
}
