import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { packageJsonPath } from './package-names.ts';
import { packageDirectory, toolRoot } from '../paths.ts';
import { gitRepositoryRoot, gitVisibleFiles } from '../repository.ts';

export type InventoryInspection = {
  readonly checkedPackageKeys: readonly string[];
  readonly violations: readonly Violation[];
};

export function inspectInventory(workspaceRoot: string, manifest: NpmManifest): InventoryInspection {
  const discoveredPackageKeys = discoverPackageKeys(workspaceRoot, manifest);
  const repositoryRoot = gitRepositoryRoot(workspaceRoot);
  const violations = [
    ...validateInventorySets(manifest, discoveredPackageKeys),
    ...validateInventoryPaths(workspaceRoot, repositoryRoot, manifest),
  ];
  return {
    checkedPackageKeys: [...new Set([...Object.keys(manifest.packages), ...discoveredPackageKeys])].sort(),
    violations,
  };
}

export function discoverPackageKeys(
  workspaceRoot: string,
  manifest: NpmManifest,
  excludedToolRoots: readonly string[] = [toolRoot],
): readonly string[] {
  const excludedRoots = [
    ...excludedToolRoots,
    ...(manifest.inventory?.exclude ?? []).map((key: string) => packageDirectory(workspaceRoot, key)),
  ];
  const keys = new Set(
    gitVisibleFiles(workspaceRoot)
      .filter((file: string) => posix.basename(file) === 'package.json')
      .filter((file: string) => existsSync(resolve(workspaceRoot, file)))
      .filter((file: string) => !excludedRoots.some((root: string) => _isInside(root, resolve(workspaceRoot, file))))
      .map(_packageKeyFromFile),
  );

  for (const [key, entry] of Object.entries(manifest.packages)) {
    if (entry.kind !== 'standalone') continue;
    const packageJson = join(packageDirectory(workspaceRoot, key), 'package.json');
    if (excludedRoots.some((root: string) => _isInside(root, packageJson))) continue;
    if (existsSync(packageJson)) keys.add(key);
  }

  return [...keys].sort();
}

export function validateInventorySets(
  manifest: NpmManifest,
  discoveredPackageKeys: readonly string[],
): readonly Violation[] {
  const declared = new Set(Object.keys(manifest.packages));
  const discovered = new Set(discoveredPackageKeys);
  const violations: Violation[] = [];

  for (const key of [...discovered].sort()) {
    if (!declared.has(key)) {
      violations.push({
        rule: 'NR-72',
        packageKey: packageJsonPath(key),
        message: `source package.json is missing from npm-manifest.json`,
      });
    }
  }
  for (const key of [...declared].sort()) {
    if (!discovered.has(key)) {
      violations.push({
        rule: 'NR-72',
        packageKey: './npm-manifest.json',
        message: `entry '${key}' has no discoverable source package.json`,
      });
    }
  }

  return violations;
}

export function validateInventoryPaths(
  workspaceRoot: string,
  repositoryRoot: string,
  manifest: NpmManifest,
): readonly Violation[] {
  const violations: Violation[] = [];

  for (const excluded of manifest.inventory?.exclude ?? []) {
    _checkExistingPath({
      violations,
      packageKey: '.',
      field: `'inventory.exclude' path '${excluded}'`,
      candidate: packageDirectory(workspaceRoot, excluded),
      root: workspaceRoot,
    });
  }

  for (const [key, entry] of Object.entries(manifest.packages)) {
    const directory = packageDirectory(workspaceRoot, key);
    _checkExistingPath({
      violations,
      packageKey: key,
      field: 'package.json',
      candidate: join(directory, 'package.json'),
      root: workspaceRoot,
    });

    if (entry.publishedRelPath !== undefined) {
      _checkExistingPath({
        violations,
        packageKey: key,
        field: `'publishedRelPath'`,
        candidate: packageDirectory(workspaceRoot, entry.publishedRelPath),
        root: workspaceRoot,
      });
    }

    for (const [index, vendored] of (entry.vendored ?? []).entries()) {
      _checkExistingPath({
        violations,
        packageKey: key,
        field: `'vendored[${index}].relPath'`,
        candidate: resolve(directory, vendored.relPath.slice(2)),
        root: directory,
      });
      if (typeof vendored.source === 'string') {
        _checkExistingPath({
          violations,
          packageKey: key,
          field: `'vendored[${index}].source'`,
          candidate: resolve(repositoryRoot, vendored.source.slice(2)),
          root: repositoryRoot,
        });
      }
    }
  }

  return violations;
}

function _packageKeyFromFile(file: string): string {
  const directory = posix.dirname(file);
  return directory === '.' ? '.' : `./${directory}`;
}

function _isInside(root: string, candidate: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

type CheckExistingPathParameters = {
  readonly violations: Violation[];
  readonly packageKey: string;
  readonly field: string;
  readonly candidate: string;
  readonly root: string;
};

function _checkExistingPath(params: CheckExistingPathParameters): void {
  const { violations, packageKey, field, candidate, root } = params;

  if (!existsSync(candidate)) return;
  const realRoot = realpathSync(root);
  const realCandidate = realpathSync(candidate);
  const rel = relative(realRoot, realCandidate);
  if (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) return;
  violations.push({
    rule: 'NR-73',
    packageKey,
    message: `${field} resolves outside '${realRoot}' to '${realCandidate}'`,
  });
}
