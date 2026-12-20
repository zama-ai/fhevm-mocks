import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

import { type Violation, subRuleField } from '../diagnostics.ts';
import { packageJsonPath } from './package-names.ts';
import type { LoadedPackage, PackageJson } from '../npm.ts';

const DIRECT_PATH_FIELDS = ['main', 'module', 'types', 'typings'] as const;

type PathClaim = {
  readonly field: string;
  readonly target: string;
};

/** A target that does not exist, with the folder of its package.json, read from there. */
export type MissingTarget = {
  readonly directory: string;
  readonly target: string;
  readonly violation: Violation;
};

export type PackageJsonPathInspection = {
  readonly checkedPackageKeys: readonly string[];
  readonly successfulClaims: readonly string[];
  readonly violations: readonly Violation[];
  readonly missingTargets: readonly MissingTarget[];
};

export function inspectPackageJsonPaths(packages: readonly LoadedPackage[]): PackageJsonPathInspection {
  const successfulClaims: string[] = [];
  const missingTargets: MissingTarget[] = [];

  for (const pkg of packages) {
    for (const claim of collectPackageJsonPathClaims(pkg.packageJson)) {
      const missing = missingTarget(pkg.directory, claim.target);
      if (missing === undefined) {
        successfulClaims.push(`${pkg.key} [${claim.field}] ${claim.target}`);
      } else {
        missingTargets.push({
          directory: pkg.directory,
          target: claim.target,
          violation: {
            rule: 'NR-07',
            packageKey: packageJsonPath(pkg.key),
            message: `'${claim.field}' target '${claim.target}' ${missing}`,
            ...subRuleField(isWildcard(claim.target) ? 'PKGFR-01.2' : 'PKGFR-01.1'),
          },
        });
      }
    }
  }

  return {
    checkedPackageKeys: packages.map((pkg) => pkg.key),
    successfulClaims,
    violations: missingTargets.map((missing) => missing.violation),
    missingTargets,
  };
}

export function collectPackageJsonPathClaims(packageJson: PackageJson): readonly PathClaim[] {
  const claims: PathClaim[] = [];
  for (const field of DIRECT_PATH_FIELDS) {
    const target = packageJson[field];
    if (target !== undefined) claims.push({ field, target });
  }
  const raw = packageJson as Record<string, unknown>;
  collectTargetClaims(raw['bin'], 'bin', false, claims);
  collectTargetClaims(raw['browser'], 'browser', false, claims);
  collectTargetClaims(raw['typesVersions'], 'typesVersions', false, claims);
  collectTargetClaims(packageJson.exports, 'exports', false, claims);
  collectTargetClaims(packageJson.imports, 'imports', true, claims);
  return claims;
}

function collectTargetClaims(value: unknown, field: string, allowExternal: boolean, claims: PathClaim[]): void {
  if (typeof value === 'string') {
    if (!allowExternal || value.startsWith('.') || value.startsWith('/')) claims.push({ field, target: value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => collectTargetClaims(entry, `${field}[${index}]`, allowExternal, claims));
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, target] of Object.entries(value)) {
    collectTargetClaims(target, `${field}[${JSON.stringify(key)}]`, allowExternal, claims);
  }
}

/** A target the check reads as a wildcard: `*`, and `?` too until PKGFI-03 makes it exact. */
export function isWildcard(target: string): boolean {
  return target.search(/[?*]/) !== -1;
}

/** The path a target needs: itself when exact, the folder before its first wildcard otherwise (PKGFR-01.2). */
export function neededPath(target: string): string {
  const wildcard = target.search(/[?*]/);
  if (wildcard === -1) return target;

  const prefix = target.slice(0, wildcard);
  return prefix.endsWith('/') ? prefix : dirname(prefix);
}

function missingTarget(packageDirectory: string, target: string): string | undefined {
  if (!isWildcard(target)) {
    return existsSync(resolve(packageDirectory, target)) ? undefined : 'does not exist';
  }

  const directory = neededPath(target);
  return isExistingDirectory(resolve(packageDirectory, directory))
    ? undefined
    : `has a missing wildcard directory '${directory}'`;
}

function isExistingDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
