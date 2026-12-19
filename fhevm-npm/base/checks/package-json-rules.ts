// The checks of the package.json fields book (rules/package-json/) that `check --rule` runs: PKGFR-01 to PKGFR-05.
// Each returns the findings of its own sub-rules and what it cannot decide. A listed package.json that the loader
// refuses stops every check: the rule is not decided, under the sub-rule that owns the refused field (PKGFI-04).

import { execFileSync } from 'node:child_process';
import { relative, resolve } from 'node:path';

import type { NpmManifest } from '../../manifest.ts';
import { type Violation, subRuleField } from '../diagnostics.ts';
import { type LoadedPackage, loadPackages } from '../npm.ts';
import { validatePackageJson } from './package-json.ts';
import { collectPackageJsonPathClaims, inspectPackageJsonPaths, neededPath } from './package-json-paths.ts';
import { packageJsonPath } from './package-names.ts';
import type { RuleDecision } from './vendoring-rules.ts';

/** Whether git ignores a path of the workspace: a build or an install writes it. */
export type GitIgnores = (workspaceRoot: string, path: string) => boolean;

/** The files that git tracks although its ignore rules exclude them, relative to the workspace root. */
export type GitTrackedIgnored = (workspaceRoot: string) => readonly string[];

type PackageJsonRule = 'PKGFR-01' | 'PKGFR-02' | 'PKGFR-03' | 'PKGFR-04' | 'PKGFR-05';

/** The sub-rule that owns each field the loader checks, as the loader's `→ at <field>` line names it. */
const LOADER_FIELD_OWNERS: Readonly<Record<string, string>> = {
  type: 'PKGFR-02.1',
  main: 'PKGFR-01.3',
  module: 'PKGFR-01.3',
  types: 'PKGFR-01.3',
  typings: 'PKGFR-01.3',
  'engines.node': 'PKGFR-05.1',
};

const LOADER_FIELD = /→ at (\S+)/;

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const gitCheckIgnore: GitIgnores = (workspaceRoot: string, path: string): boolean => {
  try {
    execFileSync('git', ['-C', workspaceRoot, 'check-ignore', '-q', path], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const gitLsTrackedIgnored: GitTrackedIgnored = (workspaceRoot: string): readonly string[] =>
  execFileSync('git', ['-C', workspaceRoot, 'ls-files', '-z', '--cached', '--ignored', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);

/** The listed package.json files, or why the rule is not decided when the loader refuses one. */
function loaded(
  workspaceRoot: string,
  manifest: NpmManifest,
  ruleId: PackageJsonRule,
): readonly LoadedPackage[] | RuleDecision {
  try {
    return loadPackages(workspaceRoot, manifest);
  } catch (error) {
    const message = errorMessage(error);
    const field = LOADER_FIELD.exec(message)?.[1];
    const owner = field === undefined ? undefined : LOADER_FIELD_OWNERS[field];
    const id = owner?.startsWith(`${ruleId}.`) === true ? owner : ruleId;

    return {
      violations: [],
      undecided: [`${id} is not decided: ${message}`],
    };
  }
}

/** The findings of `check package-json` under the sub-rules of one rule. */
function packageJsonFindings(workspaceRoot: string, manifest: NpmManifest, ruleId: PackageJsonRule): RuleDecision {
  const packages = loaded(workspaceRoot, manifest, ruleId);
  if (!Array.isArray(packages)) return packages as RuleDecision;

  return {
    violations: ownViolations(validatePackageJson(packages, manifest.packageJson), ruleId),
    undecided: [],
  };
}

const CEL_OWNED_PKGFR: ReadonlySet<string> = new Set([
  'PKGFR-02.1',
  'PKGFR-02.2',
  'PKGFR-02.3',
  'PKGFR-03.1',
  'PKGFR-03.2',
  'PKGFR-04.3',
  'PKGFR-05.1',
  'PKGFR-05.2',
]);

function ownViolations(violations: readonly Violation[], ruleId: PackageJsonRule): readonly Violation[] {
  return violations.filter(
    (violation) => violation.subRule?.startsWith(`${ruleId}.`) === true && !CEL_OWNED_PKGFR.has(violation.subRule),
  );
}

/**
 * PKGFR-01: `check package-json-paths` decides .1 and .2. A missing target that git ignores is build output: it is not
 * decided until `make compile` runs, never a finding. .4: a target that names, or a wildcard folder that holds, a file
 * that git tracks although its ignore rules exclude it.
 */
export function decidePkgfr01(
  workspaceRoot: string,
  manifest: NpmManifest,
  gitIgnores: GitIgnores = gitCheckIgnore,
  gitTrackedIgnored: GitTrackedIgnored = gitLsTrackedIgnored,
): RuleDecision {
  const packages = loaded(workspaceRoot, manifest, 'PKGFR-01');
  if (!Array.isArray(packages)) return packages as RuleDecision;

  const violations: Violation[] = [];
  const undecided: string[] = [];

  for (const missing of inspectPackageJsonPaths(packages).missingTargets) {
    const { violation } = missing;
    if (gitIgnores(workspaceRoot, resolve(missing.directory, neededPath(missing.target)))) {
      undecided.push(
        `${String(violation.subRule)} is not decided for ${violation.packageKey}: ${violation.message}, and git ignores it: run make compile`,
      );
    } else {
      violations.push(violation);
    }
  }

  let tracked: readonly string[] = [];
  try {
    tracked = gitTrackedIgnored(workspaceRoot);
  } catch (error) {
    undecided.push(`PKGFR-01.4 is not decided: git cannot list the tracked files it ignores: ${errorMessage(error)}`);
  }
  for (const pkg of packages) {
    const reported = new Set<string>();
    for (const claim of collectPackageJsonPathClaims(pkg.packageJson)) {
      const needed = relative(workspaceRoot, resolve(pkg.directory, neededPath(claim.target))).replace(/\/$/, '');
      for (const file of tracked) {
        if ((file !== needed && !file.startsWith(`${needed}/`)) || reported.has(file)) continue;
        reported.add(file);
        violations.push({
          rule: 'NR-07',
          packageKey: packageJsonPath(pkg.key),
          message:
            `'${claim.field}' target '${claim.target}' exists through ${file}, which git tracks although its ` +
            'ignore rules exclude it: build output is committed',
          ...subRuleField('PKGFR-01.4'),
        });
      }
    }
  }

  return { violations, undecided };
}

/** PKGFR-02: `check package-json` decides .1 for an absent `type`, .2 by folder name (PKGFI-07), and .3. */
export function decidePkgfr02(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return packageJsonFindings(workspaceRoot, manifest, 'PKGFR-02');
}

/** PKGFR-03: `check package-json` decides .1 and .2; .3 has no check (PKGFI-11). */
export function decidePkgfr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return packageJsonFindings(workspaceRoot, manifest, 'PKGFR-03');
}

/** PKGFR-04: `check package-json` decides .1, .2 and .3. */
export function decidePkgfr04(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return packageJsonFindings(workspaceRoot, manifest, 'PKGFR-04');
}

/** PKGFR-05: `check package-json` decides .1 and .2. */
export function decidePkgfr05(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  return packageJsonFindings(workspaceRoot, manifest, 'PKGFR-05');
}
