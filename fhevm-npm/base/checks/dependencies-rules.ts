import type { NpmManifest } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { collectPackageImports } from '../imports.ts';
import { loadPackages } from '../npm.ts';
import { listOwnedSourceFiles } from '../paths.ts';
import { type ScriptPackageUses, collectScriptPackageUses, rootDependencyBinaryIndex } from '../script-dependencies.ts';
import {
  validateDependencyGroupPlacement,
  validateDependencyOrder,
  validatePrivateRootPins,
  validateScriptDependencyDeclarations,
  validateSiblingRanges,
  validateSourceImportDeclarations,
} from './dependencies.ts';
import { validatePinnedDependencies } from './pinned-dependencies.ts';
import type { RuleDecision } from './vendoring-rules.ts';

const PRIVATE_PACKAGE_KINDS = new Set(['dev', 'shared-helper', 'internal-consumer']);

/**
 * DEPSR-01: member-to-member `file:` links (.1) and no member `file:*.tgz` (.2) are decided by DEPSR-01.1.cel and
 * DEPSR-01.2.cel; outside consumer directory links (.3) are checked only at runtime by `test-consumer` (DEPSI-02).
 */
export function decideDepsr01(): RuleDecision {
  return {
    violations: [],
    undecided: [
      'DEPSR-01.3 (outside consumer links to workspace payloads beyond the registered candidate) is not fully decided offline (DEPSI-02)',
    ],
  };
}

/**
 * DEPSR-02: declared source imports and script binaries (.1); non-walking tool `libs` (.2, undecided — DEPSI-03);
 * published `pkg/` importing `…-dev` (.3, prompt — DEPSI-04).
 */
export function decideDepsr02(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const root = packages.find((pkg) => pkg.key === '.');
  if (root === undefined) {
    return {
      violations: [],
      undecided: ['DEPSR-02 is not decided: the loaded inventory has no workspace root package'],
    };
  }
  const binaryPackages = rootDependencyBinaryIndex(workspaceRoot, root);
  const sourceUsesByPackage = new Map<string, ReadonlySet<string>>();
  const scriptUsesByPackage = new Map<string, ScriptPackageUses>();

  for (const pkg of packages) {
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind)) continue;
    const files = listOwnedSourceFiles(workspaceRoot, pkg.key, manifest);
    sourceUsesByPackage.set(pkg.key, collectPackageImports(files));
    scriptUsesByPackage.set(pkg.key, collectScriptPackageUses(pkg.packageJson.scripts, binaryPackages));
  }

  const violations: Violation[] = [
    ...validateSourceImportDeclarations({ packages, sourceUsesByPackage }).map((v): Violation => ({
      ...v,
      subRule: 'DEPSR-02.1',
    })),
    ...validateScriptDependencyDeclarations(packages, scriptUsesByPackage).map((v): Violation => ({
      ...v,
      subRule: 'DEPSR-02.1',
    })),
  ];

  return {
    violations,
    undecided: [
      'DEPSR-02.2 (non-walking tool lookup paths such as foundry.toml#libs) has no script check yet (DEPSI-03)',
    ],
  };
}

/**
 * DEPSR-03: forbidden dependencies (.1) and manifest-pin declarations/unused pins (.2) are decided by DEPSR-03.1.cel
 * and DEPSR-03.2.cel; this decides lockfile mirrors and resolved versions of manifest pins (.2).
 */
export function decideDepsr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];

  for (const v of validatePinnedDependencies(manifest, packages)) {
    if (v.packageKey === './package-lock.json' || v.packageKey.endsWith('/package-lock.json')) {
      violations.push({ ...v, subRule: 'DEPSR-03.2' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * DEPSR-04: private packages repeat root pins and declare used exact root pins (.1); dev-owner placement (.2),
 * published floors (.3), and non-package isolation (.4) are decided by DEPSR-04.2..04.4.cel.
 */
export function decideDepsr04(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const root = packages.find((pkg) => pkg.key === '.');
  if (root === undefined) {
    return {
      violations: [],
      undecided: ['DEPSR-04 is not decided: the loaded inventory has no workspace root package'],
    };
  }
  const binaryPackages = rootDependencyBinaryIndex(workspaceRoot, root);
  const usesByPackage = new Map<string, ReadonlySet<string>>();

  for (const pkg of packages) {
    if (!PRIVATE_PACKAGE_KINDS.has(pkg.inventory.kind)) continue;
    const files = listOwnedSourceFiles(workspaceRoot, pkg.key, manifest);
    const sourceUses = collectPackageImports(files);
    const scriptUses = collectScriptPackageUses(pkg.packageJson.scripts, binaryPackages);
    usesByPackage.set(pkg.key, new Set([...sourceUses, ...scriptUses.keys()]));
  }

  const violations: Violation[] = validatePrivateRootPins(packages, usesByPackage).map((v): Violation => ({
    ...v,
    subRule: 'DEPSR-04.1',
  }));
  return { violations, undecided: [] };
}

/**
 * DEPSR-05: per-group dependencies stay in members (.1), sibling range parity (.2), and alphabetical dependency
 * ordering (.3).
 */
export function decideDepsr05(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [
    ...validateDependencyGroupPlacement(packages).map((v): Violation => ({ ...v, subRule: 'DEPSR-05.1' })),
    ...validateSiblingRanges(packages).map((v): Violation => ({ ...v, subRule: 'DEPSR-05.2' })),
    ...validateDependencyOrder(packages).map((v): Violation => ({ ...v, subRule: 'DEPSR-05.3' })),
  ];
  return { violations, undecided: [] };
}
