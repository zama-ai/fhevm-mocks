import type { Violation } from '../base/diagnostics.ts';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import {
  FORGE_STD_CHAINS_FILE,
  PRIVATE_CHAINS_FILE,
  PRIVATE_GROUPS_FILE,
  inspectForgeStdChains,
  parseChainTable,
} from '../base/checks/forge-std-chains.ts';

const _A = (n: number): string => `0x${n.toString(16).padStart(40, '0')}`;

/** A config with one testnet host (chain 97, no host kmsGeneration) and one gateway. */
const CONFIG = {
  networks: {
    testnet: {
      relayerUrl: 'https://relayer.testnet.example',
      gateway: {
        contracts: {
          decryption: { address: _A(10) },
          inputVerification: { address: _A(11) },
        },
      },
      hosts: {
        bsc_testnet: {
          id: 97,
          contracts: {
            acl: { address: _A(1) },
            fhevmExecutor: { address: _A(2) },
            inputVerifier: { address: _A(3) },
            kmsVerifier: { address: _A(4) },
            protocolConfig: { address: _A(5) },
          },
        },
      },
    },
  },
};

type Overrides = Readonly<Record<string, string>>;

function _entry(group: string, chainId: number, overrides: Overrides = {}): string {
  const fields: Record<string, string> = {
    fhevmGroup: group,
    chainId: String(chainId),
    rpcUrl: '"https://rpc.example"',
    relayerUrl: '"https://relayer.testnet.example"',
    acl: _A(1),
    fhevmExecutor: _A(2),
    inputVerifier: _A(3),
    kmsVerifier: _A(4),
    protocolConfig: _A(5),
    kmsGeneration: 'address(0)',
    decryption: _A(10),
    inputVerification: _A(11),
    ...overrides,
  };
  const body = Object.entries(fields)
    .map(([key, value]: [string, string]) => `        ${key}: ${value}`)
    .join(',\n');
  return `    setFhevmChain(\n      "alias",\n      FhevmChainData({\n${body}\n      })\n    );`;
}

function _table(...entries: readonly string[]): string {
  return [
    'string constant FHEVM_TESTNET_GROUP = "testnet";',
    'string constant FHEVM_LOCAL_GROUP = "local";',
    'string constant FHEVM_DEVNET_GROUP = "devnet";',
    'contract StdFhevmChains {',
    '  function init() internal {',
    ...entries,
    '  }',
    '}',
  ].join('\n');
}

type InspectParameters = {
  readonly source: string;
  readonly config?: unknown;
  readonly fixture?: string;
  readonly privateGroups?: string;
};

function _inspect(params: InspectParameters): ReturnType<typeof inspectForgeStdChains> {
  const { source, config = CONFIG, fixture, privateGroups } = params;

  const root = mkdtempSync(join(tmpdir(), 'fhevm-npm-forge-std-chains-'));
  try {
    mkdirSync(dirname(join(root, FORGE_STD_CHAINS_FILE)), { recursive: true });
    writeFileSync(join(root, FORGE_STD_CHAINS_FILE), source);
    if (fixture !== undefined) {
      mkdirSync(dirname(join(root, PRIVATE_CHAINS_FILE)), { recursive: true });
      writeFileSync(join(root, PRIVATE_CHAINS_FILE), fixture);
    }
    if (privateGroups !== undefined) {
      mkdirSync(dirname(join(root, PRIVATE_GROUPS_FILE)), { recursive: true });
      writeFileSync(join(root, PRIVATE_GROUPS_FILE), privateGroups);
    }
    writeFileSync(join(root, 'fhevm-chains.config.json'), JSON.stringify(config));
    return inspectForgeStdChains(root);
  } finally {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  }
}

const _messages = (result: ReturnType<typeof inspectForgeStdChains>): readonly string[] =>
  result.violations.map((violation: Violation) => violation.message);

test('a table that carries the config passes, and the local group is not compared', () => {
  const result = _inspect({
    source: _table(_entry('FHEVM_TESTNET_GROUP', 97), _entry('FHEVM_LOCAL_GROUP', 31337, { acl: _A(99) })),
  });
  assert.deepEqual(_messages(result), []);
  assert.deepEqual(result.checkedKeys, ['testnet:97']);
});

test('a host address, a gateway address, kmsGeneration and the relayer URL are each compared', () => {
  const result = _inspect({
    source: _table(
      _entry('FHEVM_TESTNET_GROUP', 97, {
        acl: _A(42),
        decryption: _A(43),
        kmsGeneration: _A(44),
        relayerUrl: '"https://relayer.other.example"',
      }),
    ),
  });
  const found = _messages(result);
  assert.equal(found.length, 4);
  assert.ok(found.some((m: string) => m.includes('`acl` is') && m.includes(_A(1))));
  assert.ok(found.some((m: string) => m.includes('`decryption` is') && m.includes(_A(10))));
  assert.ok(found.some((m: string) => m.includes('`kmsGeneration` is') && m.includes('address(0)')));
  assert.ok(found.some((m: string) => m.includes('`relayerUrl` is https://relayer.other.example')));
  assert.ok(result.violations.every((violation: Violation) => violation.rule === 'NR-91'));
});

test('an address compares by value, whatever its letter case', () => {
  const upper = `0x${_A(1).slice(2).toUpperCase()}`;
  assert.deepEqual(
    _messages(
      _inspect({
        source: _table(_entry('FHEVM_TESTNET_GROUP', 97, { acl: upper })),
      }),
    ),
    [],
  );
});

test('coverage runs both ways: a config host with no entry, and an entry the config does not know', () => {
  assert.match(
    _messages(
      _inspect({
        source: _table(),
      }),
    )[0] ?? '',
    /lists testnet host bsc_testnet \(chain 97\), and the table has no entry/,
  );
  const unknown = _messages(
    _inspect({
      source: _table(_entry('FHEVM_TESTNET_GROUP', 97), _entry('FHEVM_TESTNET_GROUP', 80002)),
    }),
  );
  assert.deepEqual(unknown.length, 1);
  assert.match(unknown[0] ?? '', /testnet chain 80002 .* has no testnet host with this chain ID/);
});

test('a second entry for the same chain is reported, with the line of the first', () => {
  const found = _messages(
    _inspect({
      source: _table(_entry('FHEVM_TESTNET_GROUP', 97), _entry('FHEVM_TESTNET_GROUP', 97)),
    }),
  );
  assert.equal(found.length, 1);
  assert.match(found[0] ?? '', /a second entry for this chain; the first is at line \d+/);
});

test('the parser reads the group through the file own constants, and keeps string fields unquoted', () => {
  const [parsed] = parseChainTable(_table(_entry('FHEVM_TESTNET_GROUP', 97)));
  assert.equal(parsed?.group, 'testnet');
  assert.equal(parsed?.chainId, 97);
  assert.equal(parsed?.fields.get('relayerUrl'), 'https://relayer.testnet.example');
  assert.equal(parsed?.fields.get('kmsGeneration'), 'address(0)');
});

/** CONFIG plus one devnet host (chain 11155111), with its own gateway and relayer. */
const WITH_DEVNET = {
  networks: {
    ...CONFIG.networks,
    devnet: {
      relayerUrl: 'https://relayer.devnet.example',
      gateway: {
        contracts: {
          decryption: { address: _A(30) },
          inputVerification: { address: _A(31) },
        },
      },
      hosts: {
        ethereum_sepolia: {
          id: 11155111,
          contracts: {
            acl: { address: _A(21) },
            fhevmExecutor: { address: _A(22) },
            inputVerifier: { address: _A(23) },
            kmsVerifier: { address: _A(24) },
            protocolConfig: { address: _A(25) },
          },
        },
      },
    },
  },
};

const DEVNET_FIELDS: Overrides = {
  relayerUrl: '"https://relayer.devnet.example"',
  acl: _A(21),
  fhevmExecutor: _A(22),
  inputVerifier: _A(23),
  kmsVerifier: _A(24),
  protocolConfig: _A(25),
  decryption: _A(30),
  inputVerification: _A(31),
};

/**
 * The fixture: a library of `StdFhevmChains.FhevmChainData({ ... })` literals, its group constants imported.
 */
function _fixture(...entries: readonly string[]): string {
  return ['library DevnetChains {', '  function at(uint256 i) internal pure {', ...entries, '  }', '}'].join('\n');
}

// fix proposal FP-9: devnet is not for the public. Its hosts follow the config in the test-side fixture,
// and the published table holds none.
test('devnet hosts are compared in the test-side fixture, and the published table needs none', () => {
  const result = _inspect({
    source: _table(_entry('FHEVM_TESTNET_GROUP', 97)),
    config: WITH_DEVNET,
    fixture: _fixture(_entry('FHEVM_DEVNET_GROUP', 11155111, DEVNET_FIELDS)),
  });
  assert.deepEqual(_messages(result), []);
  assert.deepEqual(result.checkedKeys, ['devnet:11155111', 'testnet:97']);
});

test('a devnet entry in the published table is reported', () => {
  const found = _messages(
    _inspect({
      source: _table(_entry('FHEVM_TESTNET_GROUP', 97), _entry('FHEVM_DEVNET_GROUP', 11155111, DEVNET_FIELDS)),
      config: WITH_DEVNET,
      fixture: _fixture(_entry('FHEVM_DEVNET_GROUP', 11155111, DEVNET_FIELDS)),
    }),
  );
  assert.equal(found.length, 1);
  assert.match(found[0] ?? '', /devnet chain 11155111 .*: devnet is kept out of the published table/);
});

test('a devnet address in the fixture is compared, and a devnet host missing from it is reported', () => {
  const wrong = _inspect({
    source: _table(_entry('FHEVM_TESTNET_GROUP', 97)),
    config: WITH_DEVNET,
    fixture: _fixture(
      _entry('FHEVM_DEVNET_GROUP', 11155111, {
        ...DEVNET_FIELDS,
        acl: _A(99),
      }),
    ),
  });
  assert.equal(wrong.violations.length, 1);
  assert.match(wrong.violations[0]?.message ?? '', /`acl` is .* but fhevm-chains.config.json has/);
  assert.equal(wrong.violations[0]?.packageKey, `./${PRIVATE_CHAINS_FILE}`);

  const missing = _messages(
    _inspect({
      source: _table(_entry('FHEVM_TESTNET_GROUP', 97)),
      config: WITH_DEVNET,
      fixture: _fixture(),
    }),
  );
  assert.equal(missing.length, 1);
  assert.match(missing[0] ?? '', /lists devnet host ethereum_sepolia \(chain 11155111\), and the fixture has no entry/);
});

test('a published group in the fixture is reported', () => {
  const found = _messages(
    _inspect({
      source: _table(_entry('FHEVM_TESTNET_GROUP', 97)),
      config: WITH_DEVNET,
      fixture: _fixture(_entry('FHEVM_DEVNET_GROUP', 11155111, DEVNET_FIELDS), _entry('FHEVM_TESTNET_GROUP', 97)),
    }),
  );
  assert.equal(found.length, 1);
  assert.match(found[0] ?? '', /testnet chain 97 .*: testnet belongs in the published table/);
});

// FR-45: `FHEVM_DEVNET_GROUP` is not public. It lives in `_private/`, and the fixture imports it from there.
test('the fixture resolves a group constant declared in the private groups file, not in the table', () => {
  const publicTable = _table(_entry('FHEVM_TESTNET_GROUP', 97)).replace(
    'string constant FHEVM_DEVNET_GROUP = "devnet";\n',
    '',
  );
  assert.ok(!publicTable.includes('FHEVM_DEVNET_GROUP'));
  const result = _inspect({
    source: publicTable,
    config: WITH_DEVNET,
    fixture: _fixture(_entry('FHEVM_DEVNET_GROUP', 11155111, DEVNET_FIELDS)),
    privateGroups: 'string constant FHEVM_DEVNET_GROUP = "devnet";\n',
  });
  assert.deepEqual(_messages(result), []);
  assert.deepEqual(result.checkedKeys, ['devnet:11155111', 'testnet:97']);
});
