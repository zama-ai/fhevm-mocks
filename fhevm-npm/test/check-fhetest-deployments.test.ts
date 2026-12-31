import type { FhetestDeployment } from '../base/checks/fhetest-deployments.ts';
import type { JsonRpcInput } from '../base/json-rpc.ts';
import type { CommandReport, Violation } from '../base/diagnostics.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectFhetestDeployments } from '../base/checks/fhetest-deployments.ts';
import { JsonRpcRevertError } from '../base/json-rpc.ts';
import { checkFhetestDeployments } from '../commands/check-fhetest-deployments.ts';

const URL = 'https://rpc.example';

/** `cast sig "hasHandleOf(address,uint8)"`. */
const HAS_HANDLE_OF = '0x12a58551';

/** `cast sig "CONTRACT_NAME()"`. */
const CONTRACT_NAME = '0x614d08f8';

/** The ordinals that `initFheTest` seeds, as @fhevm/solidity's `FheType` numbers them. */
const SEEDED_ORDINALS: readonly number[] = [0, 2, 3, 4, 5, 6, 7, 8];

/**
 * A chain on which the contract at `address` gets code at `codeFrom`, and the handle of each seeded type for
 * `sender` at `seededFrom`, or at the block `seededFromOf` gives for its ordinal.
 */
type FakeChain = {
  readonly chainId: number;
  readonly address: string;
  readonly sender: string;
  readonly codeFrom: number;
  readonly seededFrom: number;
  /** A block per FheType ordinal, for a seed spread over several blocks. */
  readonly seededFromOf?: Readonly<Record<number, number>> | undefined;
  readonly name: string;
  /** Blocks whose state the node no longer serves. */
  readonly prunedBelow?: number | undefined;
  /**
   * The address holds another contract: its calls revert, or a fallback answers them with nothing.
   */
  readonly otherContract?: 'reverts' | 'answers-nothing' | undefined;
};

const DEPLOYMENT: FhetestDeployment = {
  key: 'testnet.ethereum_sepolia',
  group: 'testnet',
  host: 'ethereum_sepolia',
  chainId: 11155111,
  address: '0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc',
  contractName: 'FHETestv2',
  sender: '0x37AC010c1c566696326813b840319B58Bb5840E4',
  deployedAtBlock: 100,
  seededAtBlock: 101,
};

const CHAIN: FakeChain = {
  chainId: 11155111,
  address: DEPLOYMENT.address,
  sender: DEPLOYMENT.sender,
  codeFrom: 100,
  seededFrom: 101,
  name: 'FHETestv2',
};

function _abiString(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  const length = bytes.length.toString(16).padStart(64, '0');
  const padded = bytes.toString('hex').padEnd(Math.ceil(bytes.length / 32) * 64, '0');

  return `0x${'20'.padStart(64, '0')}${length}${padded}`;
}

function _abiBool(value: boolean): string {
  return `0x${(value ? '1' : '0').padStart(64, '0')}`;
}

type HasHandleInput = {
  readonly chain: FakeChain;
  readonly data: string;
  readonly block: number;
};

/**
 * Answers `hasHandleOf(sender, type)` as the contract would: true only for the seeded sender, a seeded type, and
 * a block at or after the seed of that type.
 */
function _hasHandle(input: HasHandleInput): boolean {
  const { chain, data, block } = input;
  const sender = `0x${data.slice(10 + 24, 10 + 64)}`;
  const ordinal = Number.parseInt(data.slice(10 + 64, 10 + 128), 16);

  assert.equal(data.length, 10 + 128, `hasHandleOf takes two words: ${data}`);

  if (sender.toLowerCase() !== chain.sender.toLowerCase()) return false;

  if (!SEEDED_ORDINALS.includes(ordinal)) return false;

  return block >= (chain.seededFromOf?.[ordinal] ?? chain.seededFrom);
}

function _fakeRpc(chain: FakeChain): (input: JsonRpcInput) => Promise<unknown> {
  const answerTo = (input: JsonRpcInput): unknown => {
    if (input.method === 'eth_chainId') return `0x${chain.chainId.toString(16)}`;

    const block = Number.parseInt(String(input.params[1]), 16);

    if (chain.prunedBelow !== undefined && block < chain.prunedBelow) {
      throw new Error('historical state is not available');
    }

    const isContract = (to: unknown): boolean =>
      typeof to === 'string' && to.toLowerCase() === chain.address.toLowerCase() && block >= chain.codeFrom;

    if (input.method === 'eth_getCode') return isContract(input.params[0]) ? '0x6080' : '0x';

    assert.equal(input.method, 'eth_call');

    const call = input.params[0] as {
      readonly to: string;
      readonly data: string;
    };

    if (!isContract(call.to)) return '0x';

    if (chain.otherContract === 'reverts') throw new JsonRpcRevertError('eth_call: execution reverted');

    if (chain.otherContract === 'answers-nothing') return '0x';

    if (call.data === CONTRACT_NAME) return _abiString(chain.name);

    assert.ok(call.data.startsWith(HAS_HANDLE_OF), `unexpected call ${call.data}`);

    return _abiBool(
      _hasHandle({
        chain,
        data: call.data,
        block,
      }),
    );
  };

  // Inside the promise, so that an error of the fake node rejects it, as with a real node.
  return (input: JsonRpcInput) =>
    new Promise((resolve: (answer: unknown) => void) => {
      resolve(answerTo(input));
    });
}

type InspectInput = {
  readonly deployment?: Partial<FhetestDeployment> | undefined;
  readonly chain?: Partial<FakeChain> | undefined;
  readonly url?: string | undefined;
};

async function _inspect(input: InspectInput): Promise<readonly Violation[]> {
  const result = await inspectFhetestDeployments({
    deployments: [
      {
        ...DEPLOYMENT,
        ...input.deployment,
      },
    ],
    rpcUrlOf: (): string | undefined => ('url' in input ? input.url : URL),
    rpcVariableOf: (): string | undefined => 'SEPOLIA_RPC_URL',
    rpc: _fakeRpc({
      ...CHAIN,
      ...input.chain,
    }),
  });

  return result.violations;
}

function _messages(violations: readonly Violation[]): string {
  return violations.map((violation: Violation) => violation.message).join('\n');
}

void test('exact blocks pass, with one proof per block and the name', async () => {
  const result = await inspectFhetestDeployments({
    deployments: [DEPLOYMENT],
    rpcUrlOf: (): string => URL,
    rpcVariableOf: (): string | undefined => 'SEPOLIA_RPC_URL',
    rpc: _fakeRpc(CHAIN),
  });

  assert.deepEqual(result.violations, []);
  assert.equal(result.proofs.length, 3);
});

void test('deployedAtBlock one block late fails: the contract has code at the block before', async () => {
  const violations = await _inspect({
    deployment: {
      deployedAtBlock: 101,
    },
  });

  assert.match(_messages(violations), /deployedAtBlock 101 is wrong: the contract has code at block 100/);
});

void test('deployedAtBlock one block early fails: the contract has no code at the block', async () => {
  const violations = await _inspect({
    deployment: {
      deployedAtBlock: 99,
    },
  });

  assert.match(_messages(violations), /deployedAtBlock 99 is wrong: the contract has no code at block 99/);
});

void test('seededAtBlock one block late fails: every value is there at the block before', async () => {
  const violations = await _inspect({
    deployment: {
      seededAtBlock: 102,
    },
  });

  assert.match(_messages(violations), /seededAtBlock 102 is wrong: every seeded value is already there at block 101/);
});

void test('seededAtBlock one block early fails: values are missing at the block', async () => {
  const violations = await _inspect({
    deployment: {
      seededAtBlock: 100,
    },
    chain: {
      seededFrom: 101,
    },
  });

  assert.match(_messages(violations), /seededAtBlock 100 is wrong: at block 100, no value of Bool/);
});

void test('a seed in the deploy block passes: no code at the block before proves no seeded value', async () => {
  const violations = await _inspect({
    deployment: {
      seededAtBlock: 100,
    },
    chain: {
      seededFrom: 100,
    },
  });

  assert.deepEqual(violations, []);
});

void test('a wrong CONTRACT_NAME fails', async () => {
  const violations = await _inspect({
    chain: {
      name: 'FHETestv3',
    },
  });

  assert.match(_messages(violations), /CONTRACT_NAME\(\) is "FHETestv3", not "FHETestv2"/);
});

void test('an RPC of another chain fails before any block is read', async () => {
  const violations = await _inspect({
    chain: {
      chainId: 1,
    },
  });

  assert.match(_messages(violations), /the RPC serves chain 1, not chain 11155111/);
});

void test('a missing RPC URL fails: nothing proved is not a pass', async () => {
  const violations = await _inspect({
    url: undefined,
  });

  assert.match(_messages(violations), /SEPOLIA_RPC_URL is not set: nothing is proved/);
});

void test('a node without archive state fails: an RPC error is not "no contract"', async () => {
  const violations = await _inspect({
    chain: {
      prunedBelow: 1000,
    },
  });

  assert.match(_messages(violations), /the RPC of chain 11155111 failed: historical state is not available/);
});

void test('7 of 8 values at seededAtBlock fails: the seed is not complete there', async () => {
  const violations = await _inspect({
    chain: {
      seededFromOf: {
        8: 102,
      },
    },
  });

  assert.match(_messages(violations), /seededAtBlock 101 is wrong: at block 101, no value of Uint256 for the sender/);
});

void test('7 of 8 values at the block before seededAtBlock passes: one missing value is enough', async () => {
  const violations = await _inspect({
    deployment: {
      seededAtBlock: 102,
    },
    chain: {
      seededFromOf: {
        8: 102,
      },
    },
  });

  assert.deepEqual(violations, []);
});

void test('another sender fails: the handles belong to the account that seeded them', async () => {
  const violations = await _inspect({
    deployment: {
      sender: '0x0000000000000000000000000000000000000001',
    },
  });

  assert.match(_messages(violations), /seededAtBlock 101 is wrong: at block 101, no value of Bool, Uint8/);
});

void test('a wrong address is a wrong entry, not an RPC failure', async () => {
  const violations = await _inspect({
    deployment: {
      address: '0x0000000000000000000000000000000000000002',
    },
  });

  assert.match(_messages(violations), /deployedAtBlock 100 is wrong: the contract has no code at block 100/);
  assert.match(_messages(violations), /the contract has no code at block 101: no seeded value can be read/);
  assert.doesNotMatch(_messages(violations), /RPC of chain/);
});

void test('a chain the test engine has no RPC variable for fails, and says where to add one', async () => {
  const result = await inspectFhetestDeployments({
    deployments: [DEPLOYMENT],
    rpcUrlOf: (): string | undefined => undefined,
    rpcVariableOf: (): string | undefined => undefined,
    rpc: _fakeRpc(CHAIN),
  });

  assert.match(
    _messages(result.violations),
    /the test engine knows no RPC URL variable for chain 11155111: add one to RPC_VARIABLE_OF_CHAIN_ID/,
  );
});

////////////////////////////////////////////////////////////////////////////////
// The command: the file, the environment, --chain and the JSON-RPC transport
////////////////////////////////////////////////////////////////////////////////

type WorkspaceInput = {
  readonly networks: Readonly<Record<string, unknown>>;
};

/**
 * A workspace that holds only fhetest-deployments.json, removed after the test.
 */
function _workspaceWith(input: WorkspaceInput): string {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-fhetest-deployments-'));

  writeFileSync(
    join(root, 'fhetest-deployments.json'),
    JSON.stringify({
      networks: input.networks,
    }),
  );

  return root;
}

const SEPOLIA_NETWORKS = {
  testnet: {
    ethereum_sepolia: {
      chainId: DEPLOYMENT.chainId,
      address: DEPLOYMENT.address,
      contractName: DEPLOYMENT.contractName,
      sender: DEPLOYMENT.sender,
      deployedAtBlock: DEPLOYMENT.deployedAtBlock,
      seededAtBlock: DEPLOYMENT.seededAtBlock,
    },
  },
};

type RunCommandInput = {
  readonly networks?: Readonly<Record<string, unknown>> | undefined;
  readonly chain?: string | undefined;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly useFetch?: boolean | undefined;
};

async function _runCommand(input: RunCommandInput): Promise<CommandReport> {
  const root = _workspaceWith({
    networks: input.networks ?? SEPOLIA_NETWORKS,
  });

  try {
    return await checkFhetestDeployments({
      workspaceRoot: root,
      chain: input.chain,
      environment: input.environment,
      rpc: input.useFetch === true ? undefined : _fakeRpc(CHAIN),
    });
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
}

void test('command: the RPC URL comes from the environment, and exact blocks pass', async () => {
  const report = await _runCommand({
    environment: {
      SEPOLIA_RPC_URL: URL,
    },
  });

  assert.deepEqual(report.violations, []);
  assert.deepEqual(report.checkedPackageKeys, ['./fhetest-deployments.json#testnet.ethereum_sepolia']);
});

void test('command: an empty environment fails with the name of the missing variable', async () => {
  const report = await _runCommand({
    environment: {},
  });

  assert.match(_messages(report.violations), /SEPOLIA_RPC_URL is not set: nothing is proved/);
  assert.equal(report.violations[0]?.rule, 'NR-111');
});

void test('command: a blank variable counts as not set', async () => {
  const report = await _runCommand({
    environment: {
      SEPOLIA_RPC_URL: '   ',
    },
  });

  assert.match(_messages(report.violations), /SEPOLIA_RPC_URL is not set/);
});

void test('command: --chain with no matching deployment fails and names the value', async () => {
  const report = await _runCommand({
    chain: 'polygon_amoy',
    environment: {
      SEPOLIA_RPC_URL: URL,
    },
  });

  assert.match(_messages(report.violations), /no deployment matches --chain polygon_amoy/);
});

void test('command: --chain takes a host or a full key', async () => {
  for (const chain of ['ethereum_sepolia', 'testnet.ethereum_sepolia']) {
    const report = await _runCommand({
      chain,
      environment: {
        SEPOLIA_RPC_URL: URL,
      },
    });

    assert.deepEqual(report.violations, [], chain);
  }
});

void test('command: a file with no deployment fails without naming --chain', async () => {
  const report = await _runCommand({
    networks: {},
    environment: {},
  });

  assert.match(_messages(report.violations), /fhetest-deployments\.json holds no deployment/);
  assert.doesNotMatch(_messages(report.violations), /--chain/);
});

type JsonRpcRequest = {
  readonly method: string;
};

type WithJsonRpcServerInput = {
  /** The JSON-RPC answer, without `jsonrpc` and `id`, to a request. */
  readonly answer: (request: JsonRpcRequest) => Readonly<Record<string, unknown>>;
  readonly run: (url: string) => Promise<void>;
};

/**
 * Runs `run` with the URL of a local JSON-RPC server that answers each request with `answer`.
 */
async function _withJsonRpcServer(input: WithJsonRpcServerInput): Promise<void> {
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = '';

    request.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
    });
    request.on('end', () => {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          ...input.answer(JSON.parse(body) as JsonRpcRequest),
        }),
      );
    });
  });

  await new Promise<void>((resolve: () => void) => server.listen(0, '127.0.0.1', resolve));

  try {
    const { port } = server.address() as AddressInfo;

    await input.run(`http://127.0.0.1:${String(port)}`);
  } finally {
    server.close();
  }
}

void test('command: a JSON-RPC error answer fails with the message of the node', async () => {
  await _withJsonRpcServer({
    answer: (): Readonly<Record<string, unknown>> => ({
      error: {
        code: -32000,
        message: 'missing trie node',
      },
    }),
    run: async (url: string): Promise<void> => {
      const report = await _runCommand({
        environment: {
          SEPOLIA_RPC_URL: url,
        },
        useFetch: true,
      });

      assert.match(_messages(report.violations), /the RPC of chain 11155111 failed: eth_chainId: missing trie node/);
    },
  });
});

void test('command: a reverted eth_call is a contract that is not an FHETest, not an RPC failure', async () => {
  await _withJsonRpcServer({
    answer: (request: JsonRpcRequest): Readonly<Record<string, unknown>> => {
      if (request.method === 'eth_chainId') {
        return {
          result: `0x${DEPLOYMENT.chainId.toString(16)}`,
        };
      }

      if (request.method === 'eth_getCode') {
        return {
          result: '0x6080',
        };
      }

      return {
        error: {
          code: 3,
          message: 'execution reverted',
        },
      };
    },
    run: async (url: string): Promise<void> => {
      const report = await _runCommand({
        environment: {
          SEPOLIA_RPC_URL: url,
        },
        useFetch: true,
      });

      assert.match(_messages(report.violations), /is not an FHETest/);
      assert.doesNotMatch(_messages(report.violations), /RPC of chain/);
    },
  });
});

void test('command: a malformed RPC URL fails without printing it: it may hold an API key', async () => {
  const report = await _runCommand({
    environment: {
      SEPOLIA_RPC_URL: 'endpoint.example/SECRET-KEY',
    },
    useFetch: true,
  });

  assert.match(_messages(report.violations), /SEPOLIA_RPC_URL is not a valid URL/);
  assert.doesNotMatch(_messages(report.violations), /SECRET-KEY/);
});

void test('another contract at the address that reverts is not an FHETest, not an RPC failure', async () => {
  const violations = await _inspect({
    chain: {
      otherContract: 'reverts',
    },
  });

  assert.match(_messages(violations), /the contract at 0x6Bc47f6A33c0E04235f79e1Fc9A3cCD6e7Bbb5fc is not an FHETest/);
  assert.doesNotMatch(_messages(violations), /RPC of chain/);
});

void test('another contract at the address that answers nothing is not an FHETest, not an RPC failure', async () => {
  const violations = await _inspect({
    chain: {
      otherContract: 'answers-nothing',
    },
  });

  assert.match(_messages(violations), /is not an FHETest/);
  assert.doesNotMatch(_messages(violations), /RPC of chain/);
});
