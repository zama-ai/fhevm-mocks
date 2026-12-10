import type { CommandReport } from '../base/diagnostics.ts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspectFhetestConsistency } from '../base/checks/fhetest-consistency.ts';
import { readFhetestDeployments } from '../base/checks/fhetest-deployments.ts';
import { chainsConfigPath } from '../base/fhevm-chains.ts';
import { loadInventory } from '../base/test-engine/inventory.ts';

/**
 * Holds fhetest-deployments.json to fhevm-chains.config.json and to the blocks that ALL_TESTS.json pins. Offline.
 */
export function checkFhetestConsistency(workspaceRoot: string): CommandReport {
  const inventory = loadInventory({
    inventoryFile: join(workspaceRoot, 'ALL_TESTS.json'),
    schemaFile: undefined,
  });
  const inspection = inspectFhetestConsistency({
    deployments: readFhetestDeployments(workspaceRoot),
    chainsConfig: JSON.parse(readFileSync(chainsConfigPath(workspaceRoot), 'utf8')) as unknown,
    tests: inventory.tests,
  });

  return {
    command: 'check fhetest-consistency',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'deployment(s) and pinned test(s)',
    violations: inspection.violations,
  };
}
