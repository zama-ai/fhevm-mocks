import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { type NpmManifest, isNpmPackage } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { tarballsOutDir } from '../pack-tarball.ts';
import { inspectPublishedTarball, tarballFilename } from '../publish-check.ts';
import { errorMessage } from '../test-engine/utils.ts';
import { loadVersions } from '../versions.ts';
import { validatePackageJson } from './package-json.ts';
import { REQUIRED_FILES_RULE, RULE as PUBLISHED_FILES_RULE, inspectPublishedFiles } from './published-files.ts';
import { validateScripts } from './scripts.ts';
import type { RuleDecision } from './vendoring-rules.ts';

/**
 * PAYLR-01: file whitelist (.1), BSD-3-Clause-Clear license & regular LICENSE file (.2), README.md & files listing (.3).
 */
export function decidePaylr01(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const violations: Violation[] = [];
  const packages = loadPackages(workspaceRoot, manifest);

  // .2: license field and regular LICENSE file on every published package (from validatePackageJson).
  for (const v of validatePackageJson(packages, manifest.packageJson)) {
    if (v.rule === REQUIRED_FILES_RULE) {
      violations.push({ ...v, subRule: 'PAYLR-01.2' });
    }
  }

  // .1 (whitelist) and .3 (README.md + LICENSE/README.md in files) on npm-distributed payloads.
  const pubFiles = inspectPublishedFiles(workspaceRoot, manifest);
  for (const v of pubFiles.violations) {
    if (v.rule === PUBLISHED_FILES_RULE) {
      violations.push({ ...v, subRule: 'PAYLR-01.1' });
    } else if (v.rule === REQUIRED_FILES_RULE) {
      violations.push({ ...v, subRule: 'PAYLR-01.3' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * PAYLR-03: dev owner scripts `check` & `check:publint` and `check:*` reachability (.1).
 * PAYLR-03.2 and PAYLR-03.3 are decided by CEL rules.
 */
export function decidePaylr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];
  for (const v of validateScripts(packages)) {
    if (
      v.message.includes("non-empty 'check' script") ||
      v.message.includes("non-empty 'check:publint' script") ||
      v.message.includes("not reachable from 'check'")
    ) {
      violations.push({ ...v, subRule: 'PAYLR-03.1' });
    }
  }
  return { violations, undecided: [] };
}

/**
 * PAYLR-04: tarball static checks (.1: no file: specs, central version, declared entry points present; rendered ranges
 * are left to VERSR-03.1). Missing tarballs and online registry/audit checks (.2) are undecided. .3 is a prompt.
 */
export async function decidePaylr04(workspaceRoot: string, manifest: NpmManifest): Promise<RuleDecision> {
  const violations: Violation[] = [];
  const undecided: string[] = [
    'PAYLR-04.2 (registry availability and npm audit) is not checked offline; run `./fhevm-npm-cli publish check <payload> --check-npmjs --audit`',
  ];

  const packages = loadPackages(workspaceRoot, manifest).filter(
    (pkg) => pkg.inventory.kind === 'published' && isNpmPackage(pkg.inventory),
  );
  let versions: ReturnType<typeof loadVersions>;
  try {
    versions = loadVersions(workspaceRoot);
  } catch (error) {
    return {
      violations: [],
      undecided: [...undecided, `PAYLR-04.1 cannot read versions.json: ${errorMessage(error)}`],
    };
  }

  const outDir = tarballsOutDir(workspaceRoot, manifest);
  for (const pkg of packages) {
    const central = versions.packages[pkg.key];
    if (central === undefined) {
      undecided.push(`PAYLR-04.1: ${pkg.key} has no central version in versions.json`);
      continue;
    }
    const tarball = join(outDir, tarballFilename(pkg, central));
    if (!existsSync(tarball)) {
      undecided.push(`PAYLR-04.1: tarball for ${pkg.key} not built — run \`./fhevm-npm-cli publish pack ${pkg.key}\``);
      continue;
    }
    try {
      const inspection = await inspectPublishedTarball(workspaceRoot, manifest, pkg.key);
      for (const v of inspection.violations) {
        // Rendered dependency range mismatches are owned by VERSR-03.1 (Not VERSR-03.1).
        if (v.subRule === 'VERSR-03.1') continue;
        violations.push({ ...v, subRule: 'PAYLR-04.1' });
      }
    } catch (error) {
      undecided.push(`PAYLR-04.1 could not inspect ${pkg.key}: ${errorMessage(error)}`);
    }
  }

  return { violations, undecided };
}
