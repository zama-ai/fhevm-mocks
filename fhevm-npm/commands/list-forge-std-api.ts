import { forgeStdApi } from '../base/forge-std-api.ts';

/**
 * Prints, as JSON, the API of forge-fhevm-std: the functions that a test can call, grouped by the
 * abstract contract that declares them. Fails when an API function is named with the `_` prefix, which
 * is kept for private functions.
 */
export function listForgeStdApi(workspaceRoot: string): void {
  const api = forgeStdApi(workspaceRoot);

  console.log(
    JSON.stringify(
      {
        package: api.package,
        contracts: api.contracts,
      },
      undefined,
      2,
    ),
  );

  for (const violation of api.violations) console.error(`❌ ${violation}`);
  if (api.violations.length > 0) process.exitCode = 1;
}
