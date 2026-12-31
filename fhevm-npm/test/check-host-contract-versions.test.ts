import type { VendoredVersion } from '../base/checks/host-contract-versions.ts';
import type { CommandReport, Violation } from '../base/diagnostics.ts';
import type { JsonRpcInput } from '../base/json-rpc.ts';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  contractKeyOf,
  inspectHostContractVersions,
  readVendoredVersions,
} from '../base/checks/host-contract-versions.ts';
import { JsonRpcRevertError } from '../base/json-rpc.ts';
import { checkHostContractVersions } from '../commands/check-host-contract-versions.ts';

const URL = 'https://rpc.example';

/** `cast sig "getVersion()"`. */
const GET_VERSION = '0x0d8e6e2c';

/** The block the fake chain is at. Every read must be at this block. */
const HEAD = 500;

const ACL = '0x00000000000000000000000000000000000000a1';
const EXECUTOR = '0x00000000000000000000000000000000000000e1';

const SEPOLIA = 'testnet.ethereum_sepolia';

const CHAINS_CONFIG = {
  networks: {
    testnet: {
      hosts: {
        ethereum_sepolia: {
          id: 11155111,
          contracts: {
            acl: { address: ACL },
            fhevmExecutor: { address: EXECUTOR },
          },
        },
      },
    },
  },
};

/** The vendored versions: kmsGeneration is vendored, and the chain does not have it, which is allowed. */
const VENDORED: ReadonlyMap<string, VendoredVersion> = new Map([
  [
    'acl',
    {
      version: 'ACL v0.5.0',
      sourcePath: 'host-contracts-cleartext/v14/pkg/src/contracts/ACL.sol',
    },
  ],
  [
    'fhevmExecutor',
    {
      version: 'FHEVMExecutor v0.6.0',
      sourcePath: 'host-contracts-cleartext/v14/pkg/src/contracts/FHEVMExecutor.sol',
    },
  ],
  [
    'kmsGeneration',
    {
      version: 'KMSGeneration v0.2.0',
      sourcePath: 'host-contracts-cleartext/v14/pkg/src/contracts/KMSGeneration.sol',
    },
  ],
]);

/** What each address answers to `getVersion()`: a version, `reverts`, or `nothing`. */
type FakeChain = {
  readonly chainId: number;
  readonly answers: Readonly<Record<string, string>>;
  /** The node is down: every call fails. */
  readonly down?: boolean | undefined;
};

const CHAIN: FakeChain = {
  chainId: 11155111,
  answers: {
    [ACL]: 'ACL v0.5.0',
    [EXECUTOR]: 'FHEVMExecutor v0.6.0',
  },
};

function _abiString(value: string): string {
  const bytes = Buffer.from(value, 'utf8');
  const length = bytes.length.toString(16).padStart(64, '0');
  const padded = bytes.toString('hex').padEnd(Math.ceil(bytes.length / 32) * 64, '0');

  return `0x${'20'.padStart(64, '0')}${length}${padded}`;
}

function _fakeRpc(chain: FakeChain): (input: JsonRpcInput) => Promise<unknown> {
  const answerTo = (input: JsonRpcInput): unknown => {
    if (chain.down === true) throw new Error('connect ECONNREFUSED');

    if (input.method === 'eth_chainId') return `0x${chain.chainId.toString(16)}`;

    if (input.method === 'eth_blockNumber') return `0x${HEAD.toString(16)}`;

    assert.equal(input.method, 'eth_call');

    const call = input.params[0] as {
      readonly to: string;
      readonly data: string;
    };

    assert.equal(call.data, GET_VERSION);
    assert.equal(input.params[1], `0x${HEAD.toString(16)}`, 'every read is at the block taken once per chain');

    const answer = chain.answers[call.to.toLowerCase()];

    if (answer === undefined || answer === 'nothing') return '0x';

    if (answer === 'reverts') throw new JsonRpcRevertError('eth_call: execution reverted');

    return _abiString(answer);
  };

  // Inside the promise, so that an error of the fake node rejects it, as with a real node.
  return (input: JsonRpcInput) =>
    new Promise((resolve: (answer: unknown) => void) => {
      resolve(answerTo(input));
    });
}

type InspectInput = {
  readonly hosts?: readonly string[] | undefined;
  readonly vendored?: ReadonlyMap<string, VendoredVersion> | undefined;
  readonly chain?: Partial<FakeChain> | undefined;
  readonly url?: string | undefined;
};

async function _inspect(input: InspectInput = {}): Promise<Awaited<ReturnType<typeof inspectHostContractVersions>>> {
  return inspectHostContractVersions({
    hosts: input.hosts ?? [SEPOLIA],
    chainsConfig: CHAINS_CONFIG,
    vendored: input.vendored ?? VENDORED,
    rpcUrlOf: (): string | undefined => (input.url === undefined ? URL : input.url === '' ? undefined : input.url),
    rpcVariableOf: (): string => 'SEPOLIA_RPC_URL',
    rpc: _fakeRpc({
      ...CHAIN,
      ...input.chain,
    }),
  });
}

function _messages(violations: readonly Violation[]): string {
  return violations.map((violation: Violation) => violation.message).join('\n');
}

////////////////////////////////////////////////////////////////////////////////
// The vendored versions
////////////////////////////////////////////////////////////////////////////////

void test('a contract name becomes its key in fhevm-chains.config.json', () => {
  assert.equal(contractKeyOf('ACL'), 'acl');
  assert.equal(contractKeyOf('FHEVMExecutor'), 'fhevmExecutor');
  assert.equal(contractKeyOf('HCULimit'), 'hcuLimit');
  assert.equal(contractKeyOf('KMSVerifier'), 'kmsVerifier');
  assert.equal(contractKeyOf('InputVerifier'), 'inputVerifier');
  assert.equal(contractKeyOf('PauserSet'), 'pauserSet');
});

/**
 * A temporary directory, removed after `body`.
 */
function _withDirectory(body: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-vendored-versions-'));

  try {
    body(root);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
}

function _writeSol(path: string, source: string): void {
  mkdirSync(dirname(path), {
    recursive: true,
  });
  writeFileSync(path, source);
}

const ACL_SOURCE = `contract ACL {
    string private constant CONTRACT_NAME = "ACL";
    uint256 private constant MAJOR_VERSION = 0;
    uint256 private constant MINOR_VERSION = 5;
    uint256 private constant PATCH_VERSION = 0;
}`;

void test('the vendored versions are read from the sources, in subfolders too', () => {
  _withDirectory((root: string) => {
    const contracts = join(root, 'pkg', 'src', 'contracts');

    _writeSol(join(contracts, 'ACL.sol'), ACL_SOURCE);
    _writeSol(join(contracts, 'immutable', 'PauserSet.sol'), ACL_SOURCE.replaceAll('ACL', 'PauserSet'));
    _writeSol(join(contracts, 'shared', 'Events.sol'), 'contract Events {}');

    assert.deepEqual(
      readVendoredVersions({
        workspaceRoot: root,
        directory: contracts,
      }),
      new Map([
        [
          'acl',
          {
            version: 'ACL v0.5.0',
            sourcePath: join('pkg', 'src', 'contracts', 'ACL.sol'),
          },
        ],
        [
          'pauserSet',
          {
            version: 'PauserSet v0.5.0',
            sourcePath: join('pkg', 'src', 'contracts', 'immutable', 'PauserSet.sol'),
          },
        ],
      ]),
    );
  });
});

void test('no vendored version, or a source without all three version numbers, throws', () => {
  _withDirectory((root: string) => {
    _writeSol(join(root, 'Events.sol'), 'contract Events {}');
    assert.throws(
      () =>
        readVendoredVersions({
          workspaceRoot: root,
          directory: root,
        }),
      /nothing to check against/,
    );

    _writeSol(join(root, 'ACL.sol'), ACL_SOURCE.replace(/.*PATCH_VERSION.*\n/, ''));
    assert.throws(
      () =>
        readVendoredVersions({
          workspaceRoot: root,
          directory: root,
        }),
      /not all of MAJOR/,
    );
  });
});

////////////////////////////////////////////////////////////////////////////////
// The check
////////////////////////////////////////////////////////////////////////////////

void test('every contract at its vendored version passes, and says so in detail', async () => {
  const result = await _inspect();

  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.checkedKeys, ['./fhevm-chains.config.json#testnet.ethereum_sepolia']);
  assert.deepEqual(result.proofs, [
    'testnet.ethereum_sepolia: acl is "ACL v0.5.0" at block 500',
    'testnet.ethereum_sepolia: fhevmExecutor is "FHEVMExecutor v0.6.0" at block 500',
  ]);
});

void test('a chain that disagrees with the vendored source fails, naming the contract, both versions and the source', async () => {
  const result = await _inspect({
    chain: {
      answers: {
        ...CHAIN.answers,
        [ACL]: 'ACL v0.6.0',
      },
    },
  });

  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0]?.rule, 'NR-114');
  assert.equal(result.violations[0].packageKey, './fhevm-chains.config.json#testnet.ethereum_sepolia');
  assert.match(
    _messages(result.violations),
    /acl \(0x0+a1\) at block 500: getVersion\(\) is "ACL v0\.6\.0", the vendored version is "ACL v0\.5\.0" \(host-contracts-cleartext\/v14\/pkg\/src\/contracts\/ACL\.sol\)/,
  );
});

void test('a patch-level difference fails too: the comparison is exact, not a range', async () => {
  const result = await _inspect({
    chain: {
      answers: {
        ...CHAIN.answers,
        [EXECUTOR]: 'FHEVMExecutor v0.6.1',
      },
    },
  });

  assert.match(
    _messages(result.violations),
    /"FHEVMExecutor v0\.6\.1", the vendored version is "FHEVMExecutor v0\.6\.0"/,
  );
});

void test('a contract that reverts or answers nothing fails', async () => {
  const result = await _inspect({
    chain: {
      answers: {
        [ACL]: 'reverts',
        [EXECUTOR]: 'nothing',
      },
    },
  });

  assert.match(_messages(result.violations), /acl .*getVersion\(\) reverts/);
  assert.match(_messages(result.violations), /fhevmExecutor .*getVersion\(\) answers nothing/);
  assert.deepEqual(result.proofs, []);
});

void test('a contract of the chain that no vendored source versions fails without reading the chain', async () => {
  const result = await _inspect({
    vendored: new Map([...VENDORED].filter(([key]: [string, VendoredVersion]) => key !== 'fhevmExecutor')),
  });

  assert.match(
    _messages(result.violations),
    /the contract fhevmExecutor, and no vendored contract declares its version/,
  );
  assert.deepEqual(result.proofs, []);
});

void test('an RPC that serves another chain fails without reading a version', async () => {
  const result = await _inspect({
    chain: {
      chainId: 1,
    },
  });

  assert.match(_messages(result.violations), /the RPC serves chain 1, not chain 11155111/);
});

void test('a node that is down fails: nothing read, nothing passes', async () => {
  const result = await _inspect({
    chain: {
      down: true,
    },
  });

  assert.match(_messages(result.violations), /the RPC of chain 11155111 failed: connect ECONNREFUSED/);
});

void test('a missing or invalid RPC URL fails and names the variable, never the value', async () => {
  const missing = await _inspect({
    url: '',
  });
  const invalid = await _inspect({
    url: 'not a url with-key-123',
  });

  assert.match(_messages(missing.violations), /SEPOLIA_RPC_URL is not set: nothing is checked/);
  assert.match(_messages(invalid.violations), /SEPOLIA_RPC_URL is not a valid URL/);
  assert.doesNotMatch(_messages(invalid.violations), /with-key-123/);
});

void test('a host unknown to fhevm-chains.config.json fails', async () => {
  const result = await _inspect({
    hosts: ['testnet.polygon_amoy'],
  });

  assert.match(_messages(result.violations), /has no host polygon_amoy in the group testnet/);
});

////////////////////////////////////////////////////////////////////////////////
// The command
////////////////////////////////////////////////////////////////////////////////

const SOURCE_WORKSPACE = join(import.meta.dirname, '..', '..');

type RunCommandInput = {
  readonly chain?: string | undefined;
  readonly environment: Readonly<Record<string, string | undefined>>;
};

/**
 * A workspace with the real npm-manifest.json, a fhevm-chains.config.json of Sepolia, and the two vendored sources of
 * its contracts under the current generation the manifest names, removed after the run.
 */
async function _runCommand(input: RunCommandInput): Promise<CommandReport> {
  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-check-host-contract-versions-'));
  const manifest = JSON.parse(readFileSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), 'utf8')) as {
    readonly generations: Readonly<Record<string, { readonly current: string }>>;
  };
  const contracts = join(
    root,
    manifest.generations['host-contracts-cleartext']?.current ?? '',
    'pkg',
    'src',
    'contracts',
  );

  cpSync(join(SOURCE_WORKSPACE, 'npm-manifest.json'), join(root, 'npm-manifest.json'));
  writeFileSync(join(root, 'fhevm-chains.config.json'), JSON.stringify(CHAINS_CONFIG));
  _writeSol(join(contracts, 'ACL.sol'), ACL_SOURCE);
  _writeSol(
    join(contracts, 'FHEVMExecutor.sol'),
    ACL_SOURCE.replaceAll('ACL', 'FHEVMExecutor').replace('MINOR_VERSION = 5', 'MINOR_VERSION = 6'),
  );

  try {
    return await checkHostContractVersions({
      workspaceRoot: root,
      chain: input.chain,
      hosts: [SEPOLIA],
      environment: input.environment,
      rpc: _fakeRpc(CHAIN),
    });
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
}

void test('command: the versions come from the current generation, the RPC URL from the environment', async () => {
  const report = await _runCommand({
    environment: {
      SEPOLIA_RPC_URL: URL,
    },
  });

  assert.deepEqual(report.violations, []);
  assert.deepEqual(report.checkedPackageKeys, ['./fhevm-chains.config.json#testnet.ethereum_sepolia']);
  assert.equal(report.verboseSuccesses?.length, 2);
});

void test('command: --chain takes a host or a full key, and fails on no match', async () => {
  for (const chain of ['ethereum_sepolia', 'testnet.ethereum_sepolia']) {
    const report = await _runCommand({
      chain,
      environment: {
        SEPOLIA_RPC_URL: URL,
      },
    });

    assert.deepEqual(report.violations, [], chain);
  }

  const none = await _runCommand({
    chain: 'polygon',
    environment: {},
  });

  assert.match(_messages(none.violations), /no live host matches --chain polygon/);
});
