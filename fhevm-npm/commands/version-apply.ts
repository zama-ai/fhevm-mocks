import type { NpmManifest } from '../manifest.ts';
import { loadPackages } from '../base/npm.ts';
import { applyPlan, formatPlan, guardNpmjs, planVersionApply } from '../base/version-apply.ts';
import { syncDocVersions } from '../base/doc-versions.ts';
import { syncHhV2Constants, syncHhV2ConstantsCommand } from './sync-hh-v2-constants.ts'; // hh-v2-constants

export type VersionApplyOptions = {
  readonly dryRun: boolean;
  readonly checkNpmjs: boolean;
  readonly allowDowngrade: boolean;
};

// `version apply`: plan from versions.json, optionally prove the new versions are not on npmjs.com,
// then reconcile the derived files unless --dry-run. Writes nothing when there is nothing to reconcile.
export async function versionApply(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: VersionApplyOptions,
): Promise<void> {
  const plan = planVersionApply(workspaceRoot, manifest, options.allowDowngrade);
  const packages = loadPackages(workspaceRoot, manifest);
  console.log(formatPlan(plan, packages));
  if (options.checkNpmjs) await guardNpmjs(plan.transitions, packages, registryFetch);
  syncHhV2Constants({ workspaceRoot, check: true }); // hh-v2-constants: throws before any write if hardhat/v2 is gone
  if (options.dryRun || plan.writes.length === 0) return;
  applyPlan(workspaceRoot, manifest, plan);
  syncHhV2ConstantsCommand({ workspaceRoot, check: false }); // hh-v2-constants
  // The doc pages show the new version in their generated blocks (NR-103, NR-37).
  const docs = syncDocVersions({ workspaceRoot, check: false });
  for (const page of docs.changed) console.log(`✏️ ${page}`);
  for (const violation of docs.violations) console.error(`❌ ${violation}`);
  if (docs.violations.length > 0) process.exitCode = 1;
  console.log(
    `✅ ${String(plan.transitions.length)} central edit(s); ${String(plan.writes.length)} derived write(s) ` +
      'reconciled; version check passed.',
  );
}

const registryFetch = (url: string) => fetch(url, { signal: AbortSignal.timeout(15_000) });
