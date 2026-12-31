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

/**
 * `version apply`: writes the versions of `versions.json` to every file derived from it. With `--dry-run`, only prints
 * the plan.
 */
export async function versionApply(
  workspaceRoot: string,
  manifest: NpmManifest,
  options: VersionApplyOptions,
): Promise<void> {
  // `version apply`: plan from versions.json, optionally prove the new versions are not on npmjs.com,
  // then reconcile the derived files unless --dry-run. Writes nothing when there is nothing to reconcile.
  const plan = planVersionApply({
    workspaceRoot,
    manifest,
    allowDowngrade: options.allowDowngrade,
  });
  const packages = loadPackages(workspaceRoot, manifest);
  console.log(formatPlan(plan, packages));
  if (options.checkNpmjs) await guardNpmjs(plan.transitions, packages, _registryFetch);
  // hh-v2-constants: Hardhat 2 only, delete with hardhat/v2. Throws before any write if hardhat/v2 is gone.
  syncHhV2Constants({
    workspaceRoot,
    check: true,
  });
  if (options.dryRun || plan.writes.length === 0) return;
  applyPlan({
    workspaceRoot,
    manifest,
    plan,
  });
  // hh-v2-constants: Hardhat 2 only, delete with hardhat/v2.
  syncHhV2ConstantsCommand({
    workspaceRoot,
    check: false,
  });
  // The doc pages show the new version in their generated blocks (NR-103, NR-37).
  const docs = syncDocVersions({
    workspaceRoot,
    check: false,
  });
  for (const page of docs.changed) console.log(`✏️ ${page}`);
  for (const violation of docs.violations) console.error(`❌ ${violation}`);
  if (docs.violations.length > 0) process.exitCode = 1;
  console.log(
    `✅ ${String(plan.transitions.length)} central edit(s); ${String(plan.writes.length)} derived write(s) ` +
      'reconciled; version check passed.',
  );
}

const _registryFetch = (url: string): Promise<Response> => fetch(url, { signal: AbortSignal.timeout(15_000) });
