import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import type { DependencyField, LoadedPackage, DependencyDeclaration } from '../npm.ts';
import type { ScriptPackageUses } from '../script-dependencies.ts';
import { builtinModules } from 'node:module';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { packageJsonPath } from './package-names.ts';
import { collectPackageImports } from '../imports.ts';
import {
  declarationsByName,
  dependencyDeclarations,
  dependencyFields,
  isExactVersion,
  readPackageJson,
} from '../npm.ts';
import { listOwnedSourceFiles, toolRoot } from '../paths.ts';
import { collectScriptPackageUses, rootDependencyBinaryIndex } from '../script-dependencies.ts';

const PRIVATE_PACKAGE_KINDS = new Set(['dev', 'shared-helper', 'internal-consumer']);

export function validateDependencies(
  workspaceRoot: string,
  manifest: NpmManifest,
  packages: readonly LoadedPackage[],
): readonly Violation[] {
  const root = packages.find((pkg: LoadedPackage) => pkg.key === '.');
  if (root === undefined) throw new Error('The loaded inventory has no workspace root package');
  const binaryPackages = rootDependencyBinaryIndex(workspaceRoot, root);
  const usesByPackage = new Map<string, ReadonlySet<string>>();
  const sourceUsesByPackage = new Map<string, ReadonlySet<string>>();
  const scriptUsesByPackage = new Map<string, ScriptPackageUses>();

  const importingPackages = packagesThatDeclareImports(workspaceRoot, packages);
  for (const pkg of importingPackages) {
    const files = listOwnedSourceFiles(workspaceRoot, pkg.key, manifest).filter(
      // The manifest does not list this tool, so its files look like files of the workspace root.
      (file: string) => pkg.key !== '.' || !file.startsWith(`${toolRoot}${sep}`),
    );
    const sourceUses = collectPackageImports(files);
    sourceUsesByPackage.set(pkg.key, sourceUses);
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind)) continue;
    const scriptUses = collectScriptPackageUses(pkg.packageJson.scripts, binaryPackages);
    usesByPackage.set(pkg.key, new Set([...sourceUses, ...scriptUses.keys()]));
    scriptUsesByPackage.set(pkg.key, scriptUses);
  }

  return [
    ...validateForbiddenDependencies(manifest, packages),
    ...validateDependencyOrder(packages),
    ...validateDevDependencyPlacement(packages),
    ...validateWorkspaceMemberSpecs(packages),
    ...validateSourceImportDeclarations({
      packages: importingPackages,
      sourceUsesByPackage,
    }),
    ...validatePrivateRootPins(packages, usesByPackage),
    ...validatePublishedRootPinFloors(packages),
    ...validateScriptDependencyDeclarations(packages, scriptUsesByPackage),
    ...validateDependencyGroupPlacement(packages),
    ...validateSiblingRanges(packages),
  ];
}

const NODE_BUILTINS = new Set(builtinModules);

export type SourceImportDeclarationsInput = {
  readonly packages: readonly LoadedPackage[];
  /** Package names that each package's own sources import, keyed by package key. */
  readonly sourceUsesByPackage: ReadonlyMap<string, ReadonlySet<string>>;
};

/**
 * NR-18 for source files: every package that the sources of a package import is declared in its own `package.json`.
 * Without this, the import resolves through hoisting alone, and fails the day the package is installed on its own.
 *
 * The user of an npm-distributed package never gets its `devDependencies`, so they do not count there. A mirror-only
 * package is an application that its user clones and installs, `devDependencies` included, so there they count.
 */
export function validateSourceImportDeclarations({
  packages,
  sourceUsesByPackage,
}: SourceImportDeclarationsInput): readonly Violation[] {
  const violations: Violation[] = [];
  for (const pkg of packages) {
    const declared = declarationsByName(pkg.packageJson);
    const isInstalledFromNpm = pkg.inventory.kind === 'published' && _isNpmDistributed(pkg);
    for (const packageName of [...(sourceUsesByPackage.get(pkg.key) ?? [])].sort()) {
      if (packageName === pkg.packageJson.name || NODE_BUILTINS.has(packageName)) continue;
      const declarations = declared.get(packageName) ?? [];
      const reachesTheUser = (declaration: DependencyDeclaration): boolean =>
        !isInstalledFromNpm || declaration.field !== 'devDependencies';
      if (declarations.some(reachesTheUser)) continue;
      violations.push({
        rule: 'NR-18',
        packageKey: packageJsonPath(pkg.key),
        message:
          declarations.length === 0
            ? `its sources import '${packageName}', which package.json does not declare`
            : `its sources import '${packageName}', which package.json declares only in 'devDependencies': ` +
              'npm does not install it for a user of the package',
      });
    }
  }
  return violations;
}

/**
 * The packages whose source imports are checked: the workspace roots, the private and the published packages, and this
 * tool, which the manifest does not list. A standalone consumer is installed outside the workspace, where an
 * undeclared import fails by itself.
 */
export function packagesThatDeclareImports(
  workspaceRoot: string,
  packages: readonly LoadedPackage[],
): readonly LoadedPackage[] {
  const listed = packages.filter(
    ({ inventory: { kind } }: LoadedPackage) =>
      PRIVATE_PACKAGE_KINDS.has(kind) || kind === 'published' || kind === 'workspace-root',
  );
  const toolPath = relative(workspaceRoot, toolRoot);
  // The tool can run on another workspace than its own, as its tests do.
  if (toolPath.startsWith('..') || isAbsolute(toolPath)) return listed;

  const tool: LoadedPackage = {
    key: `./${toolPath.split(sep).join('/')}`,
    directory: toolRoot,
    inventory: {
      kind: 'dev',
      type: 'esm',
      browser: false,
      member: false,
    },
    packageJson: readPackageJson(join(toolRoot, 'package.json')),
  };
  return [...listed, tool];
}

export function validateScriptDependencyDeclarations(
  packages: readonly LoadedPackage[],
  scriptUsesByPackage: ReadonlyMap<string, ScriptPackageUses>,
): readonly Violation[] {
  const root = packages.find((pkg: LoadedPackage) => pkg.key === '.');
  if (root === undefined) throw new Error('The loaded inventory has no workspace root package');
  const rootDeclarations = declarationsByName(root.packageJson);
  const violations: Violation[] = [];

  for (const pkg of packages) {
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind)) continue;
    const declared = declarationsByName(pkg.packageJson);
    for (const [packageName, binaryNames] of scriptUsesByPackage.get(pkg.key) ?? []) {
      const rootDeclaration = rootDeclarations.get(packageName)?.[0];
      if (rootDeclaration === undefined) continue;
      const binaries = [...binaryNames]
        .sort()
        .map((name: string) => `'${name}'`)
        .join(', ');
      const declarations = declared.get(packageName) ?? [];
      if (declarations.length === 0) {
        violations.push({
          rule: 'NR-18',
          packageKey: packageJsonPath(pkg.key),
          message: `npm scripts invoke ${binaries} from root dependency '${packageName}' but do not declare it; add "${packageName}": "${rootDeclaration.spec}" to 'devDependencies'`,
        });
        continue;
      }
      for (const declaration of declarations) {
        if (declaration.field === 'devDependencies') continue;
        violations.push({
          rule: 'NR-18',
          packageKey: packageJsonPath(pkg.key),
          message: `npm scripts invoke ${binaries} from package '${packageName}'; move it from '${declaration.field}' to 'devDependencies'`,
        });
      }
    }
  }

  return violations;
}

export function validateForbiddenDependencies(
  manifest: NpmManifest,
  packages: readonly LoadedPackage[],
): readonly Violation[] {
  const forbidden = new Set(manifest.dependencies?.forbidden ?? []);
  const violations: Violation[] = [];

  for (const pkg of packages) {
    const exceptions = new Set(pkg.inventory.dependencyExceptions ?? []);
    const declarations = dependencyDeclarations(pkg.packageJson);
    for (const declaration of declarations) {
      if (!forbidden.has(declaration.name) || exceptions.has(declaration.name)) continue;
      violations.push({
        rule: 'NR-20',
        packageKey: packageJsonPath(pkg.key),
        message: `package '${declaration.name}' in '${declaration.field}' is forbidden by npm-manifest.json#dependencies.forbidden`,
      });
    }
    for (const exception of exceptions) {
      if (declarations.some((declaration: DependencyDeclaration) => declaration.name === exception)) continue;
      violations.push({
        rule: 'NR-20',
        packageKey: packageJsonPath(pkg.key),
        message: `dependency exception '${exception}' is unused; remove it from this package's manifest entry`,
      });
    }
  }
  return violations;
}

export function validateDevDependencyPlacement(packages: readonly LoadedPackage[]): readonly Violation[] {
  const violations: Violation[] = [];

  for (const pkg of packages) {
    if (pkg.inventory.kind !== 'dev') continue;
    for (const field of dependencyFields) {
      if (field === 'devDependencies') continue;
      for (const name of Object.keys(pkg.packageJson[field] ?? {})) {
        violations.push({
          rule: 'NR-34',
          packageKey: packageJsonPath(pkg.key),
          message: `kind 'dev' must declare '${name}' in 'devDependencies', not '${field}'`,
        });
      }
    }
  }

  return violations;
}

export function validateDependencyOrder(packages: readonly LoadedPackage[]): readonly Violation[] {
  const violations: Violation[] = [];

  for (const pkg of packages) {
    for (const field of dependencyFields) {
      const actual = Object.keys(pkg.packageJson[field] ?? {});
      const expected = [...actual].sort();
      if (actual.some((name: string, index: number) => name !== expected[index])) {
        violations.push({
          rule: 'dependencies-order',
          packageKey: packageJsonPath(pkg.key),
          message: `'${field}' entries must be alphabetically ordered`,
        });
      }
    }
  }

  return violations;
}

/**
 * Checks that a member depends on another member with a relative `file:` link, and that an npm-distributed package
 * links only npm-distributed packages.
 */
export function validateWorkspaceMemberSpecs(packages: readonly LoadedPackage[]): readonly Violation[] {
  // A member depending on another member uses a relative `file:` link to that member's directory, whatever
  // installation root each lives in. npm links the directory, so bumping the target's version changes no
  // dependency spec and no lockfile edge; the publish layer maps the link to a registry range. An
  // npm-distributed source may link only an npm-published target — linking a private helper would ship an
  // unresolvable specifier.
  const violations: Violation[] = [];
  const members = new Set(
    packages
      .filter((pkg: LoadedPackage) => pkg.inventory.member && pkg.packageJson.name !== undefined)
      .map((pkg: LoadedPackage) => pkg.packageJson.name),
  );

  for (const source of packages) {
    if (!source.inventory.member) continue;
    for (const declaration of dependencyDeclarations(source.packageJson)) {
      if (declaration.spec.startsWith('file:')) {
        _validateFileSpec({
          source,
          declaration,
          packages,
          violations,
        });
      } else if (members.has(declaration.name)) {
        violations.push({
          rule: 'NR-15',
          packageKey: packageJsonPath(source.key),
          message:
            `package '${declaration.name}' in '${declaration.field}' is "${declaration.spec}" but names a workspace ` +
            `member; a member depends on a member through a relative file: link to its directory`,
        });
      }
    }
  }

  return violations;
}

type ValidateFileSpecParameters = {
  readonly source: LoadedPackage;
  readonly declaration: {
    readonly name: string;
    readonly field: DependencyField;
    readonly spec: string;
  };
  readonly packages: readonly LoadedPackage[];
  readonly violations: Violation[];
};

function _validateFileSpec(params: ValidateFileSpecParameters): void {
  const { source, declaration, packages, violations } = params;

  if (declaration.spec.endsWith('.tgz')) {
    violations.push({
      rule: 'NR-16',
      packageKey: packageJsonPath(source.key),
      message: `package '${declaration.name}' in '${declaration.field}' uses forbidden tarball spec "${declaration.spec}"`,
    });
    return;
  }

  const linkedTarget = packages.find(
    (candidate: LoadedPackage) => resolve(candidate.directory) === resolve(source.directory, declaration.spec.slice(5)),
  );
  if (linkedTarget?.packageJson.name !== declaration.name) {
    violations.push({
      rule: 'NR-15',
      packageKey: packageJsonPath(source.key),
      message: `file link '${declaration.name}' in '${declaration.field}' does not resolve to the manifest package having that name`,
    });
    return;
  }

  const targetIsPublishable = linkedTarget.inventory.kind === 'published' && _isNpmDistributed(linkedTarget);
  if (source.inventory.kind === 'published' && _isNpmDistributed(source) && !targetIsPublishable) {
    violations.push({
      rule: 'NR-15',
      packageKey: packageJsonPath(source.key),
      message:
        `npm-distributed package must not link private '${declaration.name}' in '${declaration.field}'; ` +
        `a published tarball cannot resolve "${declaration.spec}"`,
    });
  }
}

function _isNpmDistributed(pkg: LoadedPackage): boolean {
  return (pkg.inventory.distribution ?? ['npm']).includes('npm');
}

export function validatePrivateRootPins(
  packages: readonly LoadedPackage[],
  importsByPackage: ReadonlyMap<string, ReadonlySet<string>>,
): readonly Violation[] {
  const root = packages.find((pkg: LoadedPackage) => pkg.key === '.');
  if (root === undefined) throw new Error('The loaded inventory has no workspace root package');

  const rootPins = new Map(
    dependencyDeclarations(root.packageJson).map(
      (declaration: DependencyDeclaration) => [declaration.name, declaration.spec] as const,
    ),
  );
  const violations: Violation[] = [];

  for (const pkg of packages) {
    const checksUsage = PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind);
    const privateStandalone = pkg.inventory.kind === 'standalone' && pkg.packageJson.private === true;
    if ((!checksUsage && !privateStandalone) || pkg.inventory.distribution?.includes('mirror') === true) continue;
    const imported = importsByPackage.get(pkg.key) ?? new Set<string>();
    const declared = declarationsByName(pkg.packageJson);
    const requiredField = _requiredPrivateDependencyField(pkg.inventory.kind);

    for (const [name, pin] of rootPins) {
      const declarations = declared.get(name) ?? [];
      if (checksUsage && isExactVersion(pin) && imported.has(name) && declarations.length === 0) {
        violations.push({
          rule: 'NR-31',
          packageKey: packageJsonPath(pkg.key),
          message: `imports root-pinned package '${name}' but does not declare it; add "${name}": "${pin}" to '${requiredField}' as required for kind '${pkg.inventory.kind}'`,
        });
      }

      for (const declaration of declarations) {
        if (declaration.spec !== pin) {
          violations.push({
            rule: 'NR-31',
            packageKey: packageJsonPath(pkg.key),
            message: `package '${name}' in '${declaration.field}' is "${declaration.spec}"; the root dependency spec is "${pin}"`,
          });
        }
        // Preserve existing usage/placement policy for exact root pins only.
        if (!checksUsage || !isExactVersion(pin)) continue;
        if (!imported.has(name)) {
          violations.push({
            rule: 'NR-31',
            packageKey: packageJsonPath(pkg.key),
            message: `package '${name}' in '${declaration.field}' is root-pinned but no owned source file imports it`,
          });
        } else {
          if (declaration.field !== requiredField) {
            violations.push({
              rule: 'NR-31',
              packageKey: packageJsonPath(pkg.key),
              message: `package '${name}' must move from '${declaration.field}' to '${requiredField}' for kind '${pkg.inventory.kind}'`,
            });
          }
        }
      }
    }
  }

  return violations;
}

export function validatePublishedRootPinFloors(packages: readonly LoadedPackage[]): readonly Violation[] {
  const root = packages.find((pkg: LoadedPackage) => pkg.key === '.');
  if (root === undefined) throw new Error('The loaded inventory has no workspace root package');

  const rootPins = new Map(
    dependencyDeclarations(root.packageJson)
      .filter((declaration: DependencyDeclaration) => isExactVersion(declaration.spec))
      .map((declaration: DependencyDeclaration) => [declaration.name, declaration.spec] as const),
  );
  const violations: Violation[] = [];

  for (const pkg of packages) {
    if (pkg.inventory.kind !== 'published') continue;
    for (const field of ['dependencies', 'peerDependencies'] as const) {
      for (const [name, spec] of Object.entries(pkg.packageJson[field] ?? {})) {
        const rootPin = rootPins.get(name);
        if (rootPin === undefined) continue;
        const floor = _dependencyRangeFloor(spec);
        if (floor === rootPin) continue;

        violations.push({
          rule: 'NR-35',
          packageKey: packageJsonPath(pkg.key),
          message:
            floor === undefined
              ? `'${name}' in '${field}' has unsupported range "${spec}"; use an exact, caret, or tilde range whose floor equals root pin "${rootPin}"`
              : `'${name}' in '${field}' has range "${spec}" with floor "${floor}"; its floor must equal root pin "${rootPin}"`,
        });
      }
    }
  }

  return violations;
}

function _dependencyRangeFloor(spec: string): string | undefined {
  const match = /^[~^]?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/.exec(spec);
  return match?.[1];
}

function _requiredPrivateDependencyField(kind: string): DependencyField {
  return kind === 'shared-helper' ? 'dependencies' : 'devDependencies';
}

export function validateDependencyGroupPlacement(packages: readonly LoadedPackage[]): readonly Violation[] {
  const root = packages.find((pkg: LoadedPackage) => pkg.key === '.');
  if (root === undefined) throw new Error('The loaded inventory has no workspace root package');

  const rootDeclarations = declarationsByName(root.packageJson);
  const specsByDependency = new Map<string, Map<string, Map<string, Set<string>>>>();

  for (const pkg of packages) {
    const dependencyGroup = pkg.inventory.dependencyGroup;
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind) || dependencyGroup === undefined) continue;
    for (const declaration of dependencyDeclarations(pkg.packageJson)) {
      const byDependencyGroup = specsByDependency.get(declaration.name) ?? new Map<string, Map<string, Set<string>>>();
      const byPackage = byDependencyGroup.get(dependencyGroup) ?? new Map<string, Set<string>>();
      const specs = byPackage.get(pkg.key) ?? new Set<string>();
      specs.add(declaration.spec);
      byPackage.set(pkg.key, specs);
      byDependencyGroup.set(dependencyGroup, byPackage);
      specsByDependency.set(declaration.name, byDependencyGroup);
    }
  }

  const violations: Violation[] = [];
  for (const [name, byDependencyGroup] of specsByDependency) {
    if (byDependencyGroup.size < 2) continue;
    const specs = new Set(
      [...byDependencyGroup.values()].flatMap((byPackage: Map<string, Set<string>>) =>
        [...byPackage.values()].flatMap((values: Set<string>) => [...values]),
      ),
    );
    const rootDependencyDeclarations = rootDeclarations.get(name);
    if (specs.size > 1 && rootDependencyDeclarations !== undefined) {
      const rootSummary = rootDependencyDeclarations
        .map(
          (declaration: DependencyDeclaration) =>
            `"${declaration.spec}" in sdk/package.json field '${declaration.field}'`,
        )
        .sort()
        .join(', ');
      const packageSummary = [...byDependencyGroup.values()]
        .flatMap((byPackage: Map<string, Set<string>>) => [...byPackage])
        .map(([packageKey, values]: [string, Set<string>]) => `${packageKey}=${[...values].sort().join('|')}`)
        .sort()
        .join(', ');
      violations.push({
        rule: 'NR-32',
        packageKey: packageJsonPath('.'),
        message: `'${name}' has master declaration ${rootSummary}, but member packages across dependency groups use different ranges (${packageSummary}); remove it from sdk/package.json, or align the member ranges if the difference is unintended`,
      });
    }
  }
  return violations;
}

export function validateSiblingRanges(packages: readonly LoadedPackage[]): readonly Violation[] {
  const byDependencyGroup = new Map<string, LoadedPackage[]>();
  for (const pkg of packages) {
    const dependencyGroup = pkg.inventory.dependencyGroup;
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind) || dependencyGroup === undefined) continue;
    const siblings = byDependencyGroup.get(dependencyGroup) ?? [];
    siblings.push(pkg);
    byDependencyGroup.set(dependencyGroup, siblings);
  }

  const workspaceRoot = packages.find((pkg: LoadedPackage) => pkg.key === '.')?.directory;
  const violations: Violation[] = [];
  for (const [dependencyGroup, siblings] of byDependencyGroup) {
    const byDependency = new Map<string, Map<string, Set<string>>>();
    for (const sibling of siblings) {
      for (const declaration of dependencyDeclarations(sibling.packageJson)) {
        const byPackage = byDependency.get(declaration.name) ?? new Map<string, Set<string>>();
        const specs = byPackage.get(sibling.key) ?? new Set<string>();
        specs.add(_comparableSpec(sibling, declaration.spec, workspaceRoot));
        byPackage.set(sibling.key, specs);
        byDependency.set(declaration.name, byPackage);
      }
    }

    for (const [name, byPackage] of byDependency) {
      if (byPackage.size < 2) continue;
      const allSpecs = new Set([...byPackage.values()].flatMap((specs: Set<string>) => [...specs]));
      if (allSpecs.size < 2) continue;
      const summary = [...byPackage]
        .map(([key, specs]: [string, Set<string>]) => `${key}=${[...specs].sort().join('|')}`)
        .sort()
        .join(', ');
      for (const packageKey of byPackage.keys()) {
        violations.push({
          rule: 'NR-33',
          packageKey,
          message: `'${name}' differs between siblings in dependency group ${dependencyGroup}: ${summary}`,
        });
      }
    }
  }
  return violations;
}

/**
 * Two relative `file:` links written from different depths still name one directory (rule NR-15), so
 * siblings are compared on the directory they link, shown workspace-relative, not on the text.
 */
function _comparableSpec(pkg: LoadedPackage, spec: string, workspaceRoot: string | undefined): string {
  if (!spec.startsWith('file:')) return spec;
  const target = resolve(pkg.directory, spec.slice(5));
  return `file:${workspaceRoot === undefined ? target : `./${relative(workspaceRoot, target)}`}`;
}
