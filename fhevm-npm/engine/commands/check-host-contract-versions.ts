import type { CommandReport } from '../base/diagnostics.ts';
import type { JsonRpc } from '../base/json-rpc.ts';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  HOST_CONTRACTS_FAMILY,
  VENDORED_CONTRACTS_DIRECTORY,
  inspectHostContractVersions,
  liveHostsFromConfig,
  readVendoredVersions,
} from '../base/checks/host-contract-versions.ts';
import { chainsConfigPath } from '../base/fhevm-chains.ts';
import { environmentWithEnvFile, fetchJsonRpc, rpcUrlOf } from '../base/json-rpc.ts';
import { rpcVariableOfChainId } from '../base/test-engine/live-chains.ts';
import { loadNpmManifest } from '../manifest.ts';

export type CheckHostContractVersionsInput = {
  readonly workspaceRoot: string;
  /** Only the host whose key (`<group>.<host>`) or host is this. Undefined: every live host. */
  readonly chain?: string | undefined;
  /** Replaces the hosts checked, for tests. The default is LIVE_HOSTS. */
  readonly hosts?: readonly string[] | undefined;
  /** Replaces the network, for tests. */
  readonly rpc?: JsonRpc | undefined;
  /** Replaces the environment, for tests. The default is process.env completed by `<root>/.env`. */
  readonly environment?: Readonly<Record<string, string | undefined>> | undefined;
};

/**
 * Checks on the live chains that every host contract answers `getVersion()` with the version its vendored source
 * declares, in the current generation of host-contracts-cleartext. Network-dependent, so it is run by hand, never
 * from `make ci`.
 */
export async function checkHostContractVersions(input: CheckHostContractVersionsInput): Promise<CommandReport> {
  const environment = input.environment ?? environmentWithEnvFile(input.workspaceRoot);
  const allHosts = input.hosts ?? liveHostsFromConfig(input.workspaceRoot);
  const hosts = allHosts.filter(
    (key: string) => input.chain === undefined || key === input.chain || key.endsWith(`.${input.chain}`),
  );

  if (hosts.length === 0) {
    return {
      command: 'check host-contract-versions',
      checkedPackageKeys: [],
      checkedItemLabel: 'host chain(s)',
      violations: [
        {
          rule: 'NR-114',
          packageKey: './fhevm-chains.config.json',
          message: `no live host matches --chain ${input.chain ?? ''}: the hosts are ${allHosts.join(', ')}`,
        },
      ],
    };
  }

  const current = loadNpmManifest(join(input.workspaceRoot, 'npm-manifest.json')).generations?.[HOST_CONTRACTS_FAMILY]
    ?.current;

  if (current === undefined) {
    throw new Error(`npm-manifest.json names no current generation of ${HOST_CONTRACTS_FAMILY}`);
  }

  const inspection = await inspectHostContractVersions({
    hosts,
    chainsConfig: JSON.parse(readFileSync(chainsConfigPath(input.workspaceRoot), 'utf8')) as unknown,
    vendored: readVendoredVersions({
      workspaceRoot: input.workspaceRoot,
      directory: resolve(input.workspaceRoot, current, VENDORED_CONTRACTS_DIRECTORY),
    }),
    rpcUrlOf: (chainId: number): string | undefined =>
      rpcUrlOf({
        environment,
        variableOf: rpcVariableOfChainId,
        chainId,
      }),
    rpcVariableOf: rpcVariableOfChainId,
    rpc: input.rpc ?? fetchJsonRpc,
  });

  return {
    command: 'check host-contract-versions',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'host chain(s)',
    verboseSuccesses: inspection.proofs,
    violations: inspection.violations,
  };
}
