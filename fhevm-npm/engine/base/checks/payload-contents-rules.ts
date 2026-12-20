import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { type NpmManifest, isNpmPackage } from '../../manifest.ts';
import type { Violation } from '../diagnostics.ts';
import { loadPackages } from '../npm.ts';
import { tarballsOutDir } from '../pack-tarball.ts';
import { inspectPublishedTarball, tarballFilename } from '../publish-check.ts';
import { payloadGraph } from '../publish-render.ts';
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

  // .2: regular LICENSE file on disk (license field is decided by PAYLR-01.2.cel).
  for (const v of validatePackageJson(packages, manifest.packageJson)) {
    if (v.rule === REQUIRED_FILES_RULE && !v.message.includes('license')) {
      violations.push({ ...v, subRule: 'PAYLR-01.2' });
    }
  }

  // .1 (whitelist; "files" presence/type is decided by PAYLR-01.1.cel) and .3 (README.md on disk; LICENSE/README.md in files is decided by PAYLR-01.3.cel).
  const pubFiles = inspectPublishedFiles(workspaceRoot, manifest);
  for (const v of pubFiles.violations) {
    if (v.rule === PUBLISHED_FILES_RULE && !v.message.includes('must declare "files"')) {
      violations.push({ ...v, subRule: 'PAYLR-01.1' });
    } else if (v.rule === REQUIRED_FILES_RULE && !v.message.includes('must list')) {
      violations.push({ ...v, subRule: 'PAYLR-01.3' });
    }
  }

  return { violations, undecided: [] };
}

/**
 * PAYLR-03: `check` and `check:publint` presence is decided by PAYLR-03.1.cel; this decides `check:*` reachability
 * (.1). PAYLR-03.2 and PAYLR-03.3 are decided by CEL rules.
 */
export function decidePaylr03(workspaceRoot: string, manifest: NpmManifest): RuleDecision {
  const packages = loadPackages(workspaceRoot, manifest);
  const violations: Violation[] = [];
  for (const v of validateScripts(packages)) {
    if (v.message.includes("not reachable from 'check'")) {
      violations.push({ ...v, subRule: 'PAYLR-03.1' });
    }
  }
  violations.push(...checkMakefileCompileTargets(workspaceRoot));
  return { violations, undecided: [] };
}

/**
 * PAYLR-03.3 (PAYLI-03): checks that no `compile` / `compile-*` Makefile target invokes `pack:tarball`
 * in its prerequisites or recipe lines.
 */
export function checkMakefileCompileTargets(workspaceRoot: string, makefileText?: string): readonly Violation[] {
  const makefilePath = join(workspaceRoot, 'Makefile');
  const text = makefileText ?? (existsSync(makefilePath) ? readFileSync(makefilePath, 'utf8') : undefined);
  if (text === undefined) return [];

  const violations: Violation[] = [];
  let activeTarget: string | undefined;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*$/, '');
    const targetMatch = /^(compile(?:-[A-Za-z0-9_.-]+)?)\s*:(?!=)(.*)$/.exec(line);
    if (targetMatch?.[1] !== undefined) {
      activeTarget = targetMatch[1];
      const prereqs = targetMatch[2] ?? '';
      if (/\bpack:tarball\b/.test(prereqs)) {
        violations.push({
          rule: 'NR-63',
          subRule: 'PAYLR-03.3',
          packageKey: './Makefile',
          message: `Makefile target '${activeTarget}' must not list 'pack:tarball' as a prerequisite`,
        });
      }
      continue;
    }
    if (activeTarget !== undefined) {
      if (rawLine.startsWith('\t')) {
        if (/\bpack:tarball\b/.test(line)) {
          violations.push({
            rule: 'NR-63',
            subRule: 'PAYLR-03.3',
            packageKey: './Makefile',
            message: `Makefile target '${activeTarget}' must not invoke 'pack:tarball' in its recipe`,
          });
        }
      } else if (rawLine.trim().length > 0 && !rawLine.trimStart().startsWith('#')) {
        activeTarget = undefined;
      }
    }
  }

  return violations;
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

  // PAYLR-04.3 (PAYLI-04): verify the release workflow job graph matches `publish order`.
  violations.push(...checkReleaseWorkflowPublishOrder(workspaceRoot, manifest));

  return { violations, undecided };
}

type WorkflowJob = {
  readonly id: string;
  readonly needs: readonly string[];
  readonly uses?: string;
  readonly buildTarget?: string;
};

const RELEASE_WORKFLOW_REL = '.github/workflows/sdk-cleartext-publish-release.yml';

/**
 * Checks that `.github/workflows/sdk-cleartext-publish-release.yml` publishes every `distribution.npm.release === 'here'`
 * payload and orders its job `needs:` edges consistently with `publish order` (PAYLR-04.3, PAYLI-04).
 */
export function checkReleaseWorkflowPublishOrder(
  workspaceRoot: string,
  manifest: NpmManifest,
  workflowText?: string,
): readonly Violation[] {
  const workflowPath = join(workspaceRoot, RELEASE_WORKFLOW_REL);
  const text = workflowText ?? (existsSync(workflowPath) ? readFileSync(workflowPath, 'utf8') : undefined);
  if (text === undefined) return [];

  const jobs = parseReleaseWorkflowJobs(text);
  const jobsById = new Map(jobs.map((job) => [job.id, job]));
  const packages = loadPackages(workspaceRoot, manifest);
  const graph = payloadGraph(packages);

  const buildTargetToPayload = new Map<string, string>();
  const currentCleartext = manifest.generations?.['host-contracts-cleartext']?.current;
  if (currentCleartext !== undefined) buildTargetToPayload.set('compile-cleartext-v-cur', `${currentCleartext}/pkg`);
  buildTargetToPayload.set('compile-hh-v3-plugin', './hardhat/v3/plugin/pkg');
  buildTargetToPayload.set('compile-forge-std', './foundry/forge-fhevm-std/pkg');

  const violations: Violation[] = [];
  const payloadToJob = new Map<string, WorkflowJob>();

  for (const job of jobs) {
    if (job.uses !== './.github/workflows/sdk-cleartext-publish-package.yml') continue;
    const payload = job.buildTarget === undefined ? undefined : buildTargetToPayload.get(job.buildTarget);
    if (payload === undefined) {
      violations.push({
        rule: 'NR-63',
        subRule: 'PAYLR-04.3',
        packageKey: RELEASE_WORKFLOW_REL,
        message: `job '${job.id}' uses unknown build_target '${String(job.buildTarget)}'`,
      });
      continue;
    }
    payloadToJob.set(payload, job);
  }

  // Every payload released from this branch must have a job in the release workflow.
  for (const pkg of packages) {
    if (pkg.inventory.kind !== 'published' || pkg.inventory.distribution?.npm?.release !== 'here') continue;
    if (!payloadToJob.has(pkg.key)) {
      violations.push({
        rule: 'NR-63',
        subRule: 'PAYLR-04.3',
        packageKey: RELEASE_WORKFLOW_REL,
        message: `missing publish job for npm-released payload ${pkg.key}`,
      });
    }
  }

  const ancestors = (jobId: string, seen = new Set<string>()): ReadonlySet<string> => {
    const job = jobsById.get(jobId);
    if (job === undefined) return seen;
    for (const dep of job.needs) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      ancestors(dep, seen);
    }
    return seen;
  };

  // Every dependency edge P -> D in `publish order` must be respected by job(P) needing job(D).
  for (const [payload, deps] of graph.edges) {
    const job = payloadToJob.get(payload);
    if (job === undefined) continue;
    const requiredAncestors = ancestors(job.id);
    for (const dep of deps) {
      const depJob = payloadToJob.get(dep);
      if (depJob === undefined) continue;
      if (!requiredAncestors.has(depJob.id)) {
        violations.push({
          rule: 'NR-63',
          subRule: 'PAYLR-04.3',
          packageKey: RELEASE_WORKFLOW_REL,
          message: `job '${job.id}' (${payload}) does not depend via 'needs' on '${depJob.id}' (${dep}), violating \`publish order\``,
        });
      }
    }
  }

  return violations;
}

function parseReleaseWorkflowJobs(text: string): readonly WorkflowJob[] {
  const lines = text.split('\n');
  const jobsStart = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  if (jobsStart === -1) return [];

  const jobs: WorkflowJob[] = [];
  let current: { id: string; needs: string[]; uses?: string; buildTarget?: string } | undefined;
  let inNeedsList = false;
  let inWith = false;

  for (const rawLine of lines.slice(jobsStart + 1)) {
    const line = rawLine.replace(/\s+#.*$/, '');
    if (/^\S/.test(line) && line.trim().length > 0) break;

    const jobMatch = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (jobMatch?.[1] !== undefined) {
      if (current !== undefined) jobs.push(current);
      current = { id: jobMatch[1], needs: [] };
      inNeedsList = false;
      inWith = false;
      continue;
    }
    if (current === undefined) continue;

    if (inNeedsList) {
      const item = /^ {6}-\s*([A-Za-z0-9_-]+)\s*$/.exec(line);
      if (item?.[1] !== undefined) {
        current.needs.push(item[1]);
        continue;
      }
      if (line.trim().length > 0) inNeedsList = false;
    }

    if (inWith) {
      const bt = /^ {6}build_target:\s*['"]?([^'"\s]+)['"]?\s*$/.exec(line);
      if (bt?.[1] !== undefined) {
        current.buildTarget = bt[1];
        continue;
      }
      if (/^ {4}\S/.test(line)) inWith = false;
    }

    const needsInline = /^ {4}needs:\s*\[([^\]]*)\]\s*$/.exec(line);
    if (needsInline?.[1] !== undefined) {
      current.needs.push(
        ...needsInline[1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      );
      continue;
    }
    const needsScalar = /^ {4}needs:\s*([A-Za-z0-9_-]+)\s*$/.exec(line);
    if (needsScalar?.[1] !== undefined) {
      current.needs.push(needsScalar[1]);
      continue;
    }
    if (/^ {4}needs:\s*$/.test(line)) {
      inNeedsList = true;
      continue;
    }
    const usesMatch = /^ {4}uses:\s*['"]?([^'"\s]+)['"]?\s*$/.exec(line);
    if (usesMatch?.[1] !== undefined) {
      current.uses = usesMatch[1];
      continue;
    }
    if (/^ {4}with:\s*$/.test(line)) {
      inWith = true;
    }
  }
  if (current !== undefined) jobs.push(current);
  return jobs;
}
