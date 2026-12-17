import { isNpmPublished } from '../../manifest.ts';
import type { Violation, ViolationTag } from '../diagnostics.ts';
import type { LoadedPackage } from '../npm.ts';

export function validatePackageNames(packages: readonly LoadedPackage[]): readonly Violation[] {
  const violations: Violation[] = [];

  for (const pkg of packages) {
    const expectedName = pkg.inventory.name;
    const actualName = pkg.packageJson.name;

    if (expectedName === undefined && actualName !== undefined) {
      violations.push(
        failure({
          pkg,
          message: `package.json name "${actualName}" is forbidden for kind ${pkg.inventory.kind}`,
          rule: 'package-name',
        }),
      );
    } else if (expectedName !== undefined && actualName !== expectedName) {
      violations.push(
        failure({
          pkg,
          message: `package.json name ${quote(actualName)} does not match manifest name "${expectedName}"`,
          rule: 'package-name',
        }),
      );
    }

    // An npm-published package.json that sets private: NR-09, until DISTR-05 takes the clause. A Git-only entry
    // may set it (DISTR-05). The -dev suffix, private: true and version 0.0.0 of a private development package, and
    // a published name without -dev, are TOPOR-04.1 to 04.4: CEL rules (`check cel`).
    if (pkg.inventory.kind === 'published' && isNpmPublished(pkg.inventory) && pkg.packageJson.private === true) {
      violations.push(
        failure({
          pkg,
          message: 'an npm-published package cannot set private: true',
          rule: 'NR-09',
        }),
      );
    }
  }

  return violations;
}

/** A finding on the package.json of one package. */
type NameFailure = {
  readonly pkg: LoadedPackage;
  readonly message: string;
  readonly rule: ViolationTag;
};

/**
 * The violation of one name finding, keyed by the package.json to fix.
 */
function failure({ pkg, message, rule }: NameFailure): Violation {
  return {
    rule,
    packageKey: packageJsonKey(pkg),
    message,
  };
}

/**
 * A file inside a package, keyed the way a violation should name it: the file a reader would open to
 * fix it, not the directory it lives in — an editor turns a path with a filename into a link, and a
 * bare package key into nothing.
 */
export function fileInPackage(key: string, file: string): string {
  return key === '.' ? `./${file}` : `${key}/${file}`;
}

export function packageJsonPath(key: string): string {
  return fileInPackage(key, 'package.json');
}

export function lockfilePath(key: string): string {
  return fileInPackage(key, 'package-lock.json');
}

export function packageJsonKey(pkg: LoadedPackage): string {
  return packageJsonPath(pkg.key);
}

function quote(value: string | undefined): string {
  return value === undefined ? '<missing>' : `"${value}"`;
}
