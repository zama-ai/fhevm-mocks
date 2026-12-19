import type { Violation } from '../diagnostics.ts';
import { packageJsonPath } from './package-names.ts';
import type { LoadedPackage } from '../npm.ts';
import { rangeMajor } from '../semver.ts';

// TOPOR-03.1 to 03.5 (workspaces against the manifest members, per installation root) are CEL rules: `check cel`,
// rules/topology/checks/. What stays here needs the major of a semver range, which CEL cannot read: NR-32.
export function validateWorkspaces(packages: readonly LoadedPackage[]): readonly Violation[] {
  return dependencyMajorsSharingARoot(packages);
}

const PRIVATE_MEMBER_KINDS = new Set(['dev', 'shared-helper', 'internal-consumer']);

/**
 * NR-32: the private members of one installation root share one `node_modules`, so they declare one major of
 * each dependency. A dependency whose major differs per dependency group (hardhat 2 and 3) puts those groups
 * in separate roots. Published payloads are left out: their peer ranges state what users may have.
 */
function dependencyMajorsSharingARoot(packages: readonly LoadedPackage[]): readonly Violation[] {
  const majorsByRootAndName = new Map<string, Map<number, LoadedPackage[]>>();
  for (const pkg of packages) {
    const rootKey = installationRootOf(pkg);
    if (rootKey === undefined || !PRIVATE_MEMBER_KINDS.has(pkg.inventory.kind)) continue;

    const specs = { ...pkg.packageJson.dependencies, ...pkg.packageJson.devDependencies };
    for (const [name, spec] of Object.entries(specs)) {
      const major = rangeMajor(spec);
      if (major === undefined) continue;

      const key = `${rootKey}\0${name}`;
      const byMajor = majorsByRootAndName.get(key) ?? new Map<number, LoadedPackage[]>();
      byMajor.set(major, [...(byMajor.get(major) ?? []), pkg]);
      majorsByRootAndName.set(key, byMajor);
    }
  }

  const violations: Violation[] = [];
  for (const [key, byMajor] of majorsByRootAndName) {
    if (byMajor.size < 2) continue;

    const [rootKey, name] = key.split('\0');
    const majors = [...byMajor.keys()].sort((left, right) => left - right).join(' and ');
    for (const pkg of [...byMajor.values()].flat().sort((left, right) => left.key.localeCompare(right.key))) {
      violations.push({
        rule: 'NR-32',
        packageKey: packageJsonPath(pkg.key),
        message: `installation root '${rootKey}' holds majors ${majors} of '${name}'; a dependency whose major differs per group needs separate roots`,
      });
    }
  }
  return violations;
}

/** The installation root a member belongs to, or undefined for non-members. */
export function installationRootOf(pkg: LoadedPackage): string | undefined {
  if (!pkg.inventory.member) return undefined;
  return pkg.inventory.memberOf ?? '.';
}
