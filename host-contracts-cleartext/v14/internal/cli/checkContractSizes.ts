// Run after Forge compilation: npm run check:contract-sizes
//
// EIP-170 limits deployed runtime bytecode to 24,576 bytes. A Forge file, `CleartextForge*.sol`, is
// exempt because it is installed only in the Forge in-memory VM or on anvil, never deployed on a chain.
// The exemption holds only while both of these hold, so this checks them first:
//   - a file is named `CleartextForge*.sol` if and only if it imports `forge-std/Vm.sol`;
//   - no path that deploys on a chain or ships to users names a Forge file.

import {
  checkContractSizes,
  checkForgeDeployPaths,
  checkForgeFiles,
  EIP_170_RUNTIME_SIZE_LIMIT,
  isForgeFile,
} from '../checkContractSizes.ts';

try {
  const forgeViolations = [...checkForgeFiles(), ...checkForgeDeployPaths()];
  for (const violation of forgeViolations) console.error(`❌ ${violation}`);
  if (forgeViolations.length > 0) {
    throw new Error(`${String(forgeViolations.length)} violation(s) of the Forge file rules`);
  }

  const report = checkContractSizes();
  console.log(`🔎 EIP-170 deployed runtime limit: ${EIP_170_RUNTIME_SIZE_LIMIT.toLocaleString('en-US')} B`);

  for (const contract of report.contracts) {
    const overflow = contract.runtimeSize > EIP_170_RUNTIME_SIZE_LIMIT;
    const allowed = overflow && isForgeFile(contract.sourcePath);
    const status = allowed ? '⚠️' : overflow ? '❌' : '✅';
    const exception = allowed ? ' (allowed: a Forge file, never deployed on a chain)' : '';
    console.log(
      `${status} ${contract.sourcePath}:${contract.contractName} — ${contract.runtimeSize.toLocaleString('en-US')} B${exception}`,
    );
  }

  if (report.violations.length > 0) {
    throw new Error(
      `${String(report.violations.length)} deployable contract(s) exceed the EIP-170 limit without an exception`,
    );
  }

  console.log(
    `✅ ${String(report.contracts.length)} deployable contract(s) checked; ${String(report.allowedOverflows.length)} allowed overflow(s)`,
  );
} catch (error) {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
