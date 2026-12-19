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
          subRule: 'TOPOR-04.5',
        }),
      );
    } else if (expectedName !== undefined && actualName !== expectedName) {
      violations.push(
        failure({
          pkg,
          message: `package.json name ${quote(actualName)} does not match manifest name "${expectedName}"`,
          rule: 'package-name',
          subRule: 'TOPOR-04.5',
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
  readonly subRule?: 'TOPOR-04.5';
};

/**
 * The violation of one name finding, keyed by the package.json to fix.
 */
function failure({ pkg, message, rule, subRule }: NameFailure): Violation {
  return {
    rule,
    ...(subRule === undefined ? {} : { subRule }),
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
