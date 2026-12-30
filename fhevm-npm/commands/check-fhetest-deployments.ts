import type { FhetestDeployment } from '../base/checks/fhetest-deployments.ts';
import type { JsonRpc } from '../base/json-rpc.ts';
import type { CommandReport } from '../base/diagnostics.ts';
import {
  FHETEST_DEPLOYMENTS_FILE,
  inspectFhetestDeployments,
  readFhetestDeployments,
} from '../base/checks/fhetest-deployments.ts';
import { environmentWithEnvFile, fetchJsonRpc, rpcUrlOf } from '../base/json-rpc.ts';
import { rpcVariableOfChainId } from '../base/test-engine/live-chains.ts';

export type CheckFhetestDeploymentsInput = {
  readonly workspaceRoot: string;
  /** Only the deployments whose key (`<group>.<host>`) or host is this. Undefined: every deployment. */
  readonly chain?: string | undefined;
  /** Replaces the network, for tests. */
  readonly rpc?: JsonRpc | undefined;
  /** Replaces the environment, for tests. The default is process.env completed by `<root>/.env`. */
  readonly environment?: Readonly<Record<string, string | undefined>> | undefined;
};

/**
 * Proves on the live chains that `deployedAtBlock` and `seededAtBlock` of fhetest-deployments.json are exact.
 * Network-dependent, so it is run by hand, never from `make ci`.
 */
export async function checkFhetestDeployments(input: CheckFhetestDeploymentsInput): Promise<CommandReport> {
  const environment = input.environment ?? environmentWithEnvFile(input.workspaceRoot);
  const deployments = readFhetestDeployments(input.workspaceRoot).filter(
    (deployment: FhetestDeployment) =>
      input.chain === undefined ||
      _matchesChain({
        key: deployment.key,
        chain: input.chain,
      }),
  );

  if (deployments.length === 0) {
    return {
      command: 'check fhetest-deployments',
      checkedPackageKeys: [],
      checkedItemLabel: 'deployment(s)',
      violations: [
        {
          rule: 'NR-111',
          packageKey: `./${FHETEST_DEPLOYMENTS_FILE}`,
          message:
            input.chain === undefined
              ? `${FHETEST_DEPLOYMENTS_FILE} holds no deployment: nothing is proved`
              : `no deployment matches --chain ${input.chain}`,
        },
      ],
    };
  }

  const inspection = await inspectFhetestDeployments({
    deployments,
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
    command: 'check fhetest-deployments',
    checkedPackageKeys: inspection.checkedKeys,
    checkedItemLabel: 'deployment(s)',
    verboseSuccesses: inspection.proofs,
    violations: inspection.violations,
  };
}

type MatchesChainInput = {
  readonly key: string;
  readonly chain: string;
};

function _matchesChain(input: MatchesChainInput): boolean {
  return input.key === input.chain || input.key.endsWith(`.${input.chain}`);
}
