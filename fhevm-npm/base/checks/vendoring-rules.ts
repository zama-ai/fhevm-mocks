// The deciders of the Vendoring book (rules/vendoring/) for `check --rule`: each returns the findings of the checks
// that decide a VENDR rule, each under its sub-rule. `check --rule` keeps those of the rule it was asked for.
import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { validateVendoredPackages, vendoredPackageKeys } from './vendored.ts';

/**
 * The findings of `check vendored-origin` over every package that declares a copy: VENDR-02, and parts of VENDR-01.1
 * and VENDR-01.4. A package reached by two selectors, as a dev key and its payload, is graded once.
 */
export function vendoredOriginViolations(workspaceRoot: string, manifest: NpmManifest): readonly Violation[] {
  const seen = new Set<string>();

  return vendoredPackageKeys(workspaceRoot, manifest)
    .flatMap((selector) => validateVendoredPackages(workspaceRoot, manifest, selector))
    .filter((result) => (seen.has(result.packageKey) ? false : (seen.add(result.packageKey), true)))
    .flatMap((result) => result.violations);
}
