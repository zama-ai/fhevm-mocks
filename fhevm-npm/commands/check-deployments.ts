import type { DeploymentsGit } from '../base/checks/deployments.ts';
import type { CommandReport } from '../base/diagnostics.ts';
import { inspectDeploymentRecords, inspectFrozenRecords, realDeploymentsGit } from '../base/checks/deployments.ts';

/**
 * Checks the records in `deployments/` and, with a `base`, what changed since that commit.
 */
export function checkDeployments(options: {
  readonly workspaceRoot: string;
  readonly base?: string;
  readonly git?: DeploymentsGit;
}): CommandReport {
  // Manifest-free: it reads deployments/, fhevm-chains.config.json and, with a base, git history.
  const consistency = inspectDeploymentRecords(options.workspaceRoot);
  if (options.base === undefined) {
    return {
      command: 'check deployments',
      checkedPackageKeys: consistency.checkedRecordKeys,
      checkedItemLabel: 'deployment record(s)',
      ...(consistency.notes === undefined ? {} : { notes: consistency.notes }),
      violations: consistency.violations,
    };
  }

  const frozen = inspectFrozenRecords(options.base, options.git ?? realDeploymentsGit(options.workspaceRoot));
  return {
    command: `check deployments --base ${options.base}`,
    checkedPackageKeys: [...new Set([...consistency.checkedRecordKeys, ...frozen.checkedRecordKeys])].sort(),
    checkedItemLabel: 'deployment record(s)',
    notes: [
      ...(consistency.notes ?? []),
      ...(frozen.checkedRecordKeys.length === 0
        ? [`no deployment record exists at the merge base ${frozen.mergeBase.slice(0, 12)}: nothing is frozen yet`]
        : []),
    ],
    violations: [...consistency.violations, ...frozen.violations],
  };
}
