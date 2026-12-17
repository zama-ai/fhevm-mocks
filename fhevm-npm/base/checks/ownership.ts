import type { Violation } from '../diagnostics.ts';
import { packageJsonPath } from './package-names.ts';
import type { LoadedPackage } from '../npm.ts';

/**
 * TOPOR-05.1: each dev owner names its payload, at its own key followed by `/pkg`. TOPOR-05.2 and TOPOR-05.3 (the
 * payload is a published entry, with exactly one dev owner) are CEL rules: `check cel`.
 */
export function validateOwnership(packages: readonly LoadedPackage[]): readonly Violation[] {
  const violations: Violation[] = [];

  for (const owner of packages) {
    if (owner.inventory.kind !== 'dev') continue;
    const targetKey = owner.inventory.publishedRelPath;
    if (targetKey === undefined) {
      violations.push({
        rule: 'NR-55',
        subRule: 'TOPOR-05.1',
        packageKey: packageJsonPath(owner.key),
        message: `dev owner has no 'publishedRelPath'`,
      });
      continue;
    }

    const expectedTargetKey = `${owner.key}/pkg`;
    if (targetKey !== expectedTargetKey) {
      violations.push({
        rule: 'NR-03',
        subRule: 'TOPOR-05.1',
        packageKey: packageJsonPath(owner.key),
        message: `'publishedRelPath' is '${targetKey}'; a dev owner's payload must be '${expectedTargetKey}'`,
      });
    }
  }

  return violations;
}
