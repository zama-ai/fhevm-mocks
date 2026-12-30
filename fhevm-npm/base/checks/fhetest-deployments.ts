import type { Violation } from '../diagnostics.ts';
import type { JsonRpc } from '../json-rpc.ts';
import type { JsonObject } from '../test-engine/json.ts';
import { join } from 'node:path';
import { JsonRpcRevertError, blockTag, decodeString, hexToNumber } from '../json-rpc.ts';
import { isPlainObject, readJsonObject } from '../test-engine/json.ts';
import { errorMessage } from '../test-engine/utils.ts';

export const FHETEST_DEPLOYMENTS_FILE = 'fhetest-deployments.json';

/** `cast sig "hasHandleOf(address,uint8)"`. */
const HAS_HANDLE_OF_SELECTOR = '12a58551';

/** `cast sig "CONTRACT_NAME()"`. */
const CONTRACT_NAME_SELECTOR = '0x614d08f8';

/**
 * The FheType values that `initFheTest` seeds, with their ordinals in @fhevm/solidity's `FheType`. A deployment is
 * seeded at a block when `hasHandleOf(sender, type)` is true for every one of them.
 */
const SEEDED_FHE_TYPES: ReadonlyArray<readonly [string, number]> = [
  ['Bool', 0],
  ['Uint8', 2],
  ['Uint16', 3],
  ['Uint32', 4],
  ['Uint64', 5],
  ['Uint128', 6],
  ['Uint160', 7],
  ['Uint256', 8],
];

/** One deployment of fhetest-deployments.json, with the group and the host key it is filed under. */
export type FhetestDeployment = {
  /** `<group>.<host>`, as the file nests them. */
  readonly key: string;
  /** The network group, as in fhevm-chains.config.json. */
  readonly group: string;
  /** The host key, as in fhevm-chains.config.json. */
  readonly host: string;
  readonly chainId: number;
  readonly address: string;
  readonly contractName: string;
  readonly sender: string;
  readonly deployedAtBlock: number;
  readonly seededAtBlock: number;
};

/** A call that the contract at the address refused or did not answer: the entry is wrong, the RPC works. */
class NotFhetestError extends Error {}

export type InspectFhetestDeploymentsInput = {
  readonly deployments: readonly FhetestDeployment[];
  /** The RPC URL of a chain id, or undefined when none is set. */
  readonly rpcUrlOf: (chainId: number) => string | undefined;
  /**
   * The name of the variable that holds the RPC URL of a chain id, for the message when it is not set, or undefined
   * when the test engine knows no such variable.
   */
  readonly rpcVariableOf: (chainId: number) => string | undefined;
  readonly rpc: JsonRpc;
};

export type FhetestDeploymentsInspection = {
  readonly checkedKeys: readonly string[];
  /** One line per proof that holds, for detailed output. */
  readonly proofs: readonly string[];
  readonly violations: readonly Violation[];
};

/**
 * Reads the deployments of fhetest-deployments.json, in file order. The schema check validates the shape;
 * this reader only takes the fields it needs and fails on a file that check would refuse.
 */
export function readFhetestDeployments(workspaceRoot: string): readonly FhetestDeployment[] {
  const document = readJsonObject(join(workspaceRoot, FHETEST_DEPLOYMENTS_FILE));
  const networks = _objectField({
    object: document,
    name: 'networks',
    where: FHETEST_DEPLOYMENTS_FILE,
  });
  const deployments: FhetestDeployment[] = [];

  for (const [group, hosts] of Object.entries(networks)) {
    if (!isPlainObject(hosts)) throw new Error(`${FHETEST_DEPLOYMENTS_FILE}: networks.${group} is not an object`);

    for (const [host, entry] of Object.entries(hosts)) {
      deployments.push(
        _deploymentOf({
          group,
          host,
          entry,
        }),
      );
    }
  }

  return deployments;
}

/**
 * Proves, on the live chain of each deployment, that its two blocks are exact:
 *
 * - `deployedAtBlock`: the address has no code at the block before, and has code at the block.
 * - `seededAtBlock`: at the block before, at least one seeded value is missing for `sender`; at the block,
 *   every seeded value is there.
 *
 * It also checks that the RPC serves the chain id of the deployment and that `CONTRACT_NAME()` matches. A
 * deployment whose RPC URL is not set, or whose RPC cannot answer, is a violation: nothing is proved, so
 * nothing passes.
 */
export async function inspectFhetestDeployments(
  input: InspectFhetestDeploymentsInput,
): Promise<FhetestDeploymentsInspection> {
  const proofs: string[] = [];
  const violations: Violation[] = [];

  for (const deployment of input.deployments) {
    const violation = (message: string): Violation => ({
      rule: 'NR-111',
      packageKey: `./${FHETEST_DEPLOYMENTS_FILE}#${deployment.key}`,
      message,
    });
    const url = input.rpcUrlOf(deployment.chainId);

    if (url === undefined) {
      violations.push(
        violation(
          _missingRpcMessage({
            chainId: deployment.chainId,
            variable: input.rpcVariableOf(deployment.chainId),
          }),
        ),
      );
      continue;
    }

    if (!URL.canParse(url)) {
      const variable = input.rpcVariableOf(deployment.chainId) ?? 'the RPC URL';

      // The value is not printed: an RPC URL often holds an API key.
      violations.push(violation(`${variable} is not a valid URL: nothing is proved`));
      continue;
    }

    try {
      const found = await _proveDeployment({
        deployment,
        url,
        rpc: input.rpc,
      });

      if (found.problems.length === 0) proofs.push(...found.proofs.map((line: string) => `${deployment.key}: ${line}`));
      violations.push(...found.problems.map(violation));
    } catch (error) {
      violations.push(violation(`the RPC of chain ${String(deployment.chainId)} failed: ${errorMessage(error)}`));
    }
  }

  return {
    checkedKeys: input.deployments.map(
      (deployment: FhetestDeployment) => `./${FHETEST_DEPLOYMENTS_FILE}#${deployment.key}`,
    ),
    proofs,
    violations,
  };
}

type MissingRpcMessageInput = {
  readonly chainId: number;
  readonly variable: string | undefined;
};

function _missingRpcMessage(input: MissingRpcMessageInput): string {
  if (input.variable === undefined) {
    return (
      `the test engine knows no RPC URL variable for chain ${String(input.chainId)}: add one to ` +
      'RPC_VARIABLE_OF_CHAIN_ID in fhevm-npm/base/test-engine/live-chains.ts. Nothing is proved'
    );
  }

  return `${input.variable} is not set: nothing is proved`;
}

////////////////////////////////////////////////////////////////////////////////
// Proofs
////////////////////////////////////////////////////////////////////////////////

type ProveInput = {
  readonly deployment: FhetestDeployment;
  readonly url: string;
  readonly rpc: JsonRpc;
};

type ProveResult = {
  readonly proofs: readonly string[];
  readonly problems: readonly string[];
};

async function _proveDeployment(input: ProveInput): Promise<ProveResult> {
  const { deployment } = input;
  const chainId = hexToNumber(
    await input.rpc({
      url: input.url,
      method: 'eth_chainId',
      params: [],
    }),
  );

  if (chainId !== deployment.chainId) {
    return {
      proofs: [],
      problems: [`the RPC serves chain ${String(chainId)}, not chain ${String(deployment.chainId)}`],
    };
  }

  if (deployment.deployedAtBlock < 1) {
    return {
      proofs: [],
      problems: ['deployedAtBlock is 0: no block before it can show the contract absent'],
    };
  }

  if (deployment.seededAtBlock < deployment.deployedAtBlock) {
    return {
      proofs: [],
      problems: [`seededAtBlock ${String(deployment.seededAtBlock)} is before deployedAtBlock`],
    };
  }

  const deployed = await _proveDeployedAt(input);
  const seeded = await _orNotFhetest(async (): Promise<ProveResult> => _proveSeededAt(input));
  const named = await _orNotFhetest(async (): Promise<ProveResult> => _proveContractName(input));

  return {
    proofs: [...deployed.proofs, ...seeded.proofs, ...named.proofs],
    problems: [...deployed.problems, ...seeded.problems, ...named.problems],
  };
}

/**
 * The result of a proof, or, when the contract at the address refused a call or answered nothing, that problem.
 */
async function _orNotFhetest(prove: () => Promise<ProveResult>): Promise<ProveResult> {
  try {
    return await prove();
  } catch (error) {
    if (!(error instanceof NotFhetestError)) throw error;

    return {
      proofs: [],
      problems: [error.message],
    };
  }
}

async function _proveDeployedAt(input: ProveInput): Promise<ProveResult> {
  const block = input.deployment.deployedAtBlock;
  const before = await _hasCode({
    ...input,
    block: block - 1,
  });
  const at = await _hasCode({
    ...input,
    block,
  });
  const problems: string[] = [];

  if (before)
    problems.push(`deployedAtBlock ${String(block)} is wrong: the contract has code at block ${String(block - 1)}`);

  if (!at)
    problems.push(`deployedAtBlock ${String(block)} is wrong: the contract has no code at block ${String(block)}`);

  return {
    proofs: [`no code at block ${String(block - 1)}, code at block ${String(block)} (deployedAtBlock)`],
    problems,
  };
}

async function _proveSeededAt(input: ProveInput): Promise<ProveResult> {
  const block = input.deployment.seededAtBlock;
  const missingAt = await _missingSeededTypes({
    ...input,
    block,
  });
  const problems: string[] = [];

  if (missingAt === undefined) {
    return {
      proofs: [],
      problems: [`the contract has no code at block ${String(block)}: no seeded value can be read`],
    };
  }

  if (missingAt.length > 0) {
    problems.push(
      `seededAtBlock ${String(block)} is wrong: at block ${String(block)}, no value of ${missingAt.join(', ')} for the sender`,
    );
  }

  // Before deployedAtBlock the contract has no code, which _proveDeployedAt shows: nothing can be seeded.
  if (block - 1 < input.deployment.deployedAtBlock) {
    return {
      proofs: [
        `no contract at block ${String(block - 1)}, so no seeded value; every seeded value at block ${String(block)} (seededAtBlock)`,
      ],
      problems,
    };
  }

  const missingBefore = await _missingSeededTypes({
    ...input,
    block: block - 1,
  });

  // _proveDeployedAt shows that the contract has code from deployedAtBlock on; no code here contradicts it.
  if (missingBefore === undefined) {
    problems.push(`the contract has no code at block ${String(block - 1)}: no seeded value can be read`);

    return {
      proofs: [],
      problems,
    };
  }

  if (missingBefore.length === 0) {
    problems.push(
      `seededAtBlock ${String(block)} is wrong: every seeded value is already there at block ${String(block - 1)}`,
    );
  }

  return {
    proofs: [
      `${String(missingBefore.length)} of ${String(SEEDED_FHE_TYPES.length)} seeded values missing at block ` +
        `${String(block - 1)}, every seeded value at block ${String(block)} (seededAtBlock)`,
    ],
    problems,
  };
}

async function _proveContractName(input: ProveInput): Promise<ProveResult> {
  const data = await _callFhetest({
    ...input,
    block: input.deployment.seededAtBlock,
    signature: 'CONTRACT_NAME()',
    data: CONTRACT_NAME_SELECTOR,
  });
  const name = decodeString(data);

  if (name !== input.deployment.contractName) {
    return {
      proofs: [],
      problems: [`CONTRACT_NAME() is ${JSON.stringify(name)}, not ${JSON.stringify(input.deployment.contractName)}`],
    };
  }

  return {
    proofs: [`CONTRACT_NAME() is ${JSON.stringify(name)}`],
    problems: [],
  };
}

////////////////////////////////////////////////////////////////////////////////
// Calls
////////////////////////////////////////////////////////////////////////////////

type AtBlockInput = ProveInput & {
  readonly block: number;
};

async function _hasCode(input: AtBlockInput): Promise<boolean> {
  const code = await input.rpc({
    url: input.url,
    method: 'eth_getCode',
    params: [input.deployment.address, blockTag(input.block)],
  });

  if (typeof code !== 'string' || !/^0x([0-9a-f]{2})*$/i.test(code)) {
    throw new Error(`eth_getCode at block ${String(input.block)} answered ${JSON.stringify(code)}`);
  }

  return code !== '0x';
}

/**
 * The seeded FheTypes for which `hasHandleOf(sender, type)` is false at the block, or undefined when the contract
 * has no code there: a call to an address without code answers `0x`, which would read as "nothing seeded" for a
 * wrong reason. A wrong entry, not an RPC failure: the caller reports it as a problem of the entry.
 */
async function _missingSeededTypes(input: AtBlockInput): Promise<readonly string[] | undefined> {
  if (!(await _hasCode(input))) return undefined;

  const missing: string[] = [];

  for (const [name, ordinal] of SEEDED_FHE_TYPES) {
    const data = await _callFhetest({
      ...input,
      signature: 'hasHandleOf(address,uint8)',
      data: `0x${HAS_HANDLE_OF_SELECTOR}${_word(input.deployment.sender.slice(2))}${_word(ordinal.toString(16))}`,
    });

    if (!_decodeBool(data)) missing.push(name);
  }

  return missing;
}

type CallFhetestInput = AtBlockInput & {
  /** The signature of the function called, for the message. */
  readonly signature: string;
  readonly data: string;
};

/**
 * One `eth_call` to the deployment at the block. Throws NotFhetestError when the contract reverts or answers
 * nothing: an address that holds another contract, or none, is a wrong entry, not an RPC failure.
 */
async function _callFhetest(input: CallFhetestInput): Promise<string> {
  const notFhetest = (what: string): NotFhetestError =>
    new NotFhetestError(
      `the contract at ${input.deployment.address} is not an FHETest: ${input.signature} ${what} at block ` +
        String(input.block),
    );
  let data: unknown;

  try {
    data = await input.rpc({
      url: input.url,
      method: 'eth_call',
      params: [
        {
          to: input.deployment.address,
          data: input.data,
        },
        blockTag(input.block),
      ],
    });
  } catch (error) {
    if (error instanceof JsonRpcRevertError) throw notFhetest('reverts');

    throw error;
  }

  if (data === '0x') throw notFhetest('answers nothing');

  if (typeof data !== 'string') throw new Error(`eth_call answered ${JSON.stringify(data)}`);

  return data;
}

////////////////////////////////////////////////////////////////////////////////
// ABI and hex
////////////////////////////////////////////////////////////////////////////////

function _word(hex: string): string {
  return hex.toLowerCase().padStart(64, '0');
}

function _decodeBool(value: unknown): boolean {
  if (typeof value !== 'string' || !/^0x[0-9a-f]{64}$/i.test(value)) {
    throw new Error(`expected an ABI-encoded bool, got ${JSON.stringify(value)}`);
  }

  const number = BigInt(value);

  if (number > 1n) throw new Error(`expected an ABI-encoded bool, got ${value}`);

  return number === 1n;
}

////////////////////////////////////////////////////////////////////////////////
// Reading the file
////////////////////////////////////////////////////////////////////////////////

type ObjectFieldInput = {
  readonly object: JsonObject;
  readonly name: string;
  readonly where: string;
};

function _objectField(input: ObjectFieldInput): JsonObject {
  const value = input.object[input.name];

  if (!isPlainObject(value)) throw new Error(`${input.where}: ${input.name} is not an object`);

  return value;
}

type DeploymentOfInput = {
  readonly group: string;
  readonly host: string;
  readonly entry: unknown;
};

function _deploymentOf(input: DeploymentOfInput): FhetestDeployment {
  const key = `${input.group}.${input.host}`;
  const where = `${FHETEST_DEPLOYMENTS_FILE}: networks.${key}`;

  if (!isPlainObject(input.entry)) throw new Error(`${where} is not an object`);

  const integer = (name: string): number => {
    const value = (input.entry as JsonObject)[name];

    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
      throw new Error(`${where}.${name} is not a non-negative integer`);
    }

    return value;
  };
  const text = (name: string): string => {
    const value = (input.entry as JsonObject)[name];

    if (typeof value !== 'string') throw new Error(`${where}.${name} is not a string`);

    return value;
  };

  return {
    key,
    group: input.group,
    host: input.host,
    chainId: integer('chainId'),
    address: text('address'),
    contractName: text('contractName'),
    sender: text('sender'),
    deployedAtBlock: integer('deployedAtBlock'),
    seededAtBlock: integer('seededAtBlock'),
  };
}
