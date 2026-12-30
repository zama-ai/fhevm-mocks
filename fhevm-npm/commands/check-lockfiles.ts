import type { LockfileContent } from '../base/checks/lockfile-registry.ts';
import type { CheckCommand, CommandContext } from '../base/command.ts';
import type { LoadedPackage } from '../base/npm.ts';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { validateLockfileRegistry } from '../base/checks/lockfile-registry.ts';
import { validateLockfiles } from '../base/checks/lockfiles.ts';
import { loadPackages } from '../base/npm.ts';

export const checkLockfiles: CheckCommand = (context: CommandContext) => {
  const packages = loadPackages(context.workspaceRoot, context.manifest);
  const tracked = _gitLockfiles(context.workspaceRoot);
  const lockfiles = _lockfilesOf({
    workspaceRoot: context.workspaceRoot,
    packages,
    tracked: tracked ?? [],
  });

  return {
    command: 'check lockfiles',
    checkedPackageKeys: [
      ...packages.map((pkg: LoadedPackage) => pkg.key),
      ...lockfiles.map((file: LockfileContent) => file.key),
    ],
    checkedItemLabel: 'package(s) and lockfile(s)',
    notes:
      tracked === undefined
        ? [
            'git could not list the lockfiles: NR-113 read only the lockfiles of the packages of the manifest, ' +
              'not the others, such as fhevm-npm/package-lock.json',
          ]
        : [],
    violations: [...validateLockfiles(packages), ...validateLockfileRegistry(lockfiles)],
  };
};

type LockfilesOfInput = {
  readonly workspaceRoot: string;
  readonly packages: readonly LoadedPackage[];
  /** The lockfiles that git tracks or would track, as absolute paths. */
  readonly tracked: readonly string[];
};

/**
 * Every lockfile of the workspace, parsed: the one of each package of the manifest, and every other that git does not
 * ignore, such as fhevm-npm's own or a doc site's, which belong to no package of the manifest. A lockfile that is not
 * valid JSON is left to npm, which fails on it with its own message.
 */
function _lockfilesOf(input: LockfilesOfInput): readonly LockfileContent[] {
  const files = new Set<string>([
    ...input.packages.map((pkg: LoadedPackage) => join(pkg.directory, 'package-lock.json')),
    ...input.tracked,
  ]);

  return [...files]
    .filter((file: string) => existsSync(file))
    .sort()
    .flatMap((file: string) => {
      try {
        return [
          {
            key: `./${relative(input.workspaceRoot, file)}`,
            lockfile: JSON.parse(readFileSync(file, 'utf8')) as unknown,
          },
        ];
      } catch {
        return [];
      }
    });
}

/**
 * The package-lock.json files that git tracks or would track, as absolute paths. Undefined when git cannot list
 * them, outside a git repository for one: the caller says so in a note, so that a partial scan never reads as a pass.
 */
function _gitLockfiles(workspaceRoot: string): readonly string[] | undefined {
  const result = spawnSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*package-lock.json'],
    {
      cwd: workspaceRoot,
      encoding: 'utf8',
    },
  );

  if (result.status !== 0) return undefined;

  return result.stdout
    .split('\0')
    .filter((file: string) => file !== '')
    .map((file: string) => join(workspaceRoot, file));
}
