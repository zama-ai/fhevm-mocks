import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import type { DuplicateJsonKey } from '../json.ts';
import { duplicateJsonKeys } from '../json.ts';
import { inspectGeneratedDeclared } from './generated.ts';
import { packageJsonPath } from './package-names.ts';
import { packageDirectory, toolRoot } from '../paths.ts';
import { gitVisibleFiles } from '../repository.ts';

export type InventoryInspection = {
  readonly checkedPackageKeys: readonly string[];
  readonly violations: readonly Violation[];
};

export function inspectInventory(workspaceRoot: string, manifest: NpmManifest): InventoryInspection {
  const discoveredPackageKeys = discoverPackageKeys(workspaceRoot, manifest);
  const manifestText = readFileSync(resolve(workspaceRoot, 'npm-manifest.json'), 'utf8');
  const violations = [
    ...validateUniquePackageKeys(manifestText),
    ...validateInventorySets(manifest, discoveredPackageKeys),
    ...validateInventoryPaths({
      workspaceRoot,
      manifest,
    }),
    ...inspectGeneratedDeclared(workspaceRoot, manifest),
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
    ...(manifest.inventory?.exclude ?? []).map((key) => packageDirectory(workspaceRoot, key)),
  ];
  const keys = new Set(
    gitVisibleFiles(workspaceRoot)
      .filter((file) => posix.basename(file) === 'package.json')
      .filter((file) => existsSync(resolve(workspaceRoot, file)))
      .filter((file) => !excludedRoots.some((root) => isInside(root, resolve(workspaceRoot, file))))
      .map(packageKeyFromFile),
  );

  for (const [key, entry] of Object.entries(manifest.packages)) {
    if (entry.kind !== 'standalone') continue;
    const packageJson = join(packageDirectory(workspaceRoot, key), 'package.json');
    if (excludedRoots.some((root) => isInside(root, packageJson))) continue;
    if (existsSync(packageJson)) keys.add(key);
  }

  return [...keys].sort();
}

/**
 * NR-71: `npm-manifest.json` writes each key of `packages` once. `JSON.parse` keeps only the last copy of a key
 * written twice, so this check reads the raw text.
 */
export function validateUniquePackageKeys(manifestText: string): readonly Violation[] {
  return duplicateJsonKeys(manifestText)
    .filter((duplicate: DuplicateJsonKey) => duplicate.pointer === '/packages')
    .map((duplicate: DuplicateJsonKey) => ({
      rule: 'NR-71',
      subRule: 'TOPOR-01.2',
      packageKey: './npm-manifest.json',
      message: `key '${duplicate.key}' is written ${duplicate.count} times in packages`,
    }));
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
        subRule: 'TOPOR-01.2',
        packageKey: packageJsonPath(key),
        message: `source package.json is missing from npm-manifest.json`,
      });
    }
  }
  for (const key of [...declared].sort()) {
    if (!discovered.has(key)) {
      violations.push({
        rule: 'NR-72',
        subRule: 'TOPOR-01.2',
        packageKey: './npm-manifest.json',
        message: `entry '${key}' has no discoverable source package.json`,
      });
    }
  }

  return violations;
}

export type InventoryPathsInput = {
  readonly workspaceRoot: string;
  readonly manifest: NpmManifest;
};

/**
 * NR-73: each manifest path that exists resolves, after following symlinks, inside its root: the workspace root,
 * or the entry's folder for `vendored[].relPath` and `generated[].relPath`.
 */
export function validateInventoryPaths(input: InventoryPathsInput): readonly Violation[] {
  const { workspaceRoot, manifest } = input;
  const violations: Violation[] = [];

  for (const excluded of manifest.inventory?.exclude ?? []) {
    checkExistingPath(
      violations,
      '.',
      `'inventory.exclude' path '${excluded}'`,
      packageDirectory(workspaceRoot, excluded),
      workspaceRoot,
    );
  }

  if (manifest.tarballs !== undefined) {
    checkExistingPath(
      violations,
      '.',
      `'tarballs.relPath'`,
      packageDirectory(workspaceRoot, manifest.tarballs.relPath),
      workspaceRoot,
    );
  }

  for (const [key, entry] of Object.entries(manifest.packages)) {
    const directory = packageDirectory(workspaceRoot, key);
    checkExistingPath(violations, key, 'package.json', join(directory, 'package.json'), workspaceRoot);

    if (entry.publishedRelPath !== undefined) {
      checkExistingPath(
        violations,
        key,
        `'publishedRelPath'`,
        packageDirectory(workspaceRoot, entry.publishedRelPath),
        workspaceRoot,
      );
    }

    for (const [index, generated] of (entry.generated ?? []).entries()) {
      checkExistingPath(
        violations,
        key,
        `'generated[${index}].relPath'`,
        resolve(directory, generated.relPath.slice(2)),
        directory,
      );
    }

    for (const [index, vendored] of (entry.vendored ?? []).entries()) {
      checkExistingPath(
        violations,
        key,
        `'vendored[${index}].relPath'`,
        resolve(directory, vendored.relPath.slice(2)),
        directory,
      );
      if (typeof vendored.source === 'string') {
        checkExistingPath(
          violations,
          key,
          `'vendored[${index}].source'`,
          resolve(workspaceRoot, vendored.source.slice(2)),
          workspaceRoot,
        );
      }
    }
  }

  return violations;
}

function packageKeyFromFile(file: string): string {
  const directory = posix.dirname(file);
  return directory === '.' ? '.' : `./${directory}`;
}

function isInside(root: string, candidate: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function checkExistingPath(
  violations: Violation[],
  packageKey: string,
  field: string,
  candidate: string,
  root: string,
): void {
  if (!existsSync(candidate)) return;
  const realRoot = realpathSync(root);
  const realCandidate = realpathSync(candidate);
  const rel = relative(realRoot, realCandidate);
  if (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)) return;
  violations.push({
    rule: 'NR-73',
    subRule: 'TOPOR-01.3',
    packageKey,
    message: `${field} resolves outside '${realRoot}' to '${realCandidate}'`,
  });
}
