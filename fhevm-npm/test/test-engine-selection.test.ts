import type { SelectionFilters } from '../base/test-engine/filters.ts';
import type { Chain, Test } from '../base/test-engine/inventory.ts';
import type { Environment } from '../base/test-engine/live-chains.ts';
import type { ResolvedTest, SelectionRequest } from '../base/test-engine/selection.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSelection } from '../base/test-engine/selection.ts';
import { ANVIL_CHAIN, SEPOLIA_CHAIN, fixtureInventory, fixtureTest } from './test-engine-fixtures.ts';

const INVENTORY = fixtureInventory({
  'test-plain': fixtureTest(),
  'test-anvil': fixtureTest({ chains: [ANVIL_CHAIN] }),
  'test-sepolia': fixtureTest({
    ci: false,
    chains: [SEPOLIA_CHAIN],
  }),
  'test-skipped': fixtureTest({
    skipped: true,
    chains: [ANVIL_CHAIN],
  }),
});

type RequestParts = Partial<Pick<SelectionRequest, 'ids' | 'ci'>> & SelectionFilters;

/** An environment that sets the RPC URL of Sepolia, so that the tests on that chain can run. */
const WITH_SEPOLIA = { SEPOLIA_RPC_URL: 'https://sepolia.example.invalid' };

function _states(parts: RequestParts, environment: Environment = WITH_SEPOLIA): Record<string, string> {
  const { ids = [], ci = false, ...filters } = parts;
  const resolved = resolveSelection({
    inventory: INVENTORY,
    request: {
      ids,
      ci,
      filters,
    },
    environment,
  });

  return Object.fromEntries(resolved.map((entry: ResolvedTest) => [entry.id, entry.state]));
}

test('an empty request selects every test, and a skipped test is skipped', () => {
  assert.deepEqual(_states({}), {
    'test-plain': 'selected',
    'test-anvil': 'selected',
    'test-sepolia': 'selected',
    'test-skipped': 'skipped',
  });
});

test('every test of the inventory gets a state, in the order of the inventory', () => {
  assert.deepEqual(Object.keys(_states({ ids: ['test-sepolia'] })), [...INVENTORY.tests.keys()]);
});

test('exact IDs select those tests only', () => {
  assert.deepEqual(_states({ ids: ['test-anvil', 'test-plain'] }), {
    'test-plain': 'selected',
    'test-anvil': 'selected',
    'test-sepolia': 'not-selected',
    'test-skipped': 'not-selected',
  });
});

test('a skipped test is never selected, even when an ID names it', () => {
  assert.equal(_states({ ids: ['test-skipped'] })['test-skipped'], 'skipped');
});

test('a skipped test that the selection leaves out is not selected', () => {
  assert.equal(_states({ ids: ['test-plain'] })['test-skipped'], 'not-selected');
});

test('the CI selection leaves out the tests with "ci": false', () => {
  assert.deepEqual(_states({ ci: true }), {
    'test-plain': 'selected',
    'test-anvil': 'selected',
    'test-sepolia': 'not-selected',
    'test-skipped': 'skipped',
  });
});

test('a regular expression selects the tests whose ID matches', () => {
  assert.deepEqual(_states({ match: '^test-(plain|sep)' }), {
    'test-plain': 'selected',
    'test-anvil': 'not-selected',
    'test-sepolia': 'selected',
    'test-skipped': 'not-selected',
  });
});

test('a chain id and a runtime select the tests with such a chain', () => {
  assert.equal(_states({ chainId: 11155111 })['test-sepolia'], 'selected');
  assert.equal(_states({ chainId: 11155111 })['test-anvil'], 'not-selected');
  assert.equal(_states({ runtime: 'anvil' })['test-anvil'], 'selected');
  assert.equal(_states({ runtime: 'anvil' })['test-plain'], 'not-selected');
});

test('filters combine: a test must match all of them', () => {
  assert.deepEqual(
    _states({
      ci: true,
      runtime: 'anvil',
      match: 'anvil',
    }),
    {
      'test-plain': 'not-selected',
      'test-anvil': 'selected',
      'test-sepolia': 'not-selected',
      'test-skipped': 'not-selected',
    },
  );
  assert.equal(
    _states({
      ids: ['test-sepolia'],
      ci: true,
    })['test-sepolia'],
    'not-selected',
  );
});

test('an ID that the inventory does not hold is rejected', () => {
  assert.throws(() => _states({ ids: ['test-plain', 'test-nope'] }), /holds no test with ID 'test-nope'/);
});

test('an invalid regular expression is rejected', () => {
  assert.throws(() => _states({ match: '(' }), /'\(' is not a valid regular expression/);
});

////////////////////////////////////////////////////////////////////////////////
// Live chains
////////////////////////////////////////////////////////////////////////////////

const FORK_OF_TWO: Chain[] = [
  {
    chainid: 11155111,
    fhevm: 'testnet',
    runtime: 'remote',
    wallet: false,
  },
  {
    chainid: 1,
    fhevm: 'mainnet',
    runtime: 'forge-fork',
  },
  {
    chainid: 11155111,
    fhevm: 'testnet',
    runtime: 'forge-fork',
  },
];

function _resolveLive(tests: Readonly<Record<string, Test>>, environment: Environment): readonly ResolvedTest[] {
  const request = {
    ids: [],
    ci: false,
    filters: {},
  };

  return resolveSelection({
    inventory: fixtureInventory(tests),
    request,
    environment,
  });
}

test('a test whose live chain has no RPC URL variable set is unavailable, and names the variable', () => {
  assert.equal(_states({}, {})['test-sepolia'], 'unavailable');
  assert.equal(_states({}, { SEPOLIA_RPC_URL: '  ' })['test-sepolia'], 'unavailable', 'an empty value is not set');
  assert.equal(_states({}, {})['test-anvil'], 'selected', 'a local chain needs no RPC URL variable');

  const [sepolia] = _resolveLive({ 'test-sepolia': fixtureTest({ chains: [SEPOLIA_CHAIN] }) }, {});

  assert.deepEqual(sepolia?.missingVariables, ['SEPOLIA_RPC_URL']);
});

test('a test needs the variable of each of its live chains, a fork included, each named once', () => {
  const tests = { 'test-two': fixtureTest({ chains: FORK_OF_TWO }) };
  const [none] = _resolveLive(tests, {});
  const [one] = _resolveLive(tests, WITH_SEPOLIA);
  const [both] = _resolveLive(tests, {
    ...WITH_SEPOLIA,
    MAINNET_RPC_URL: 'https://mainnet.example.invalid',
  });

  assert.deepEqual(none?.missingVariables, ['SEPOLIA_RPC_URL', 'MAINNET_RPC_URL']);
  assert.deepEqual([one?.state, one?.missingVariables], ['unavailable', ['MAINNET_RPC_URL']]);
  assert.deepEqual([both?.state, both?.missingVariables], ['selected', undefined]);
});

test('not selected and skipped come before unavailable', () => {
  assert.equal(_states({ ci: true }, {})['test-sepolia'], 'not-selected');

  const [skipped] = _resolveLive(
    {
      'test-off': fixtureTest({
        skipped: true,
        chains: [SEPOLIA_CHAIN],
      }),
    },
    {},
  );

  assert.equal(skipped?.state, 'skipped');
});

test('a live chain whose variable the engine does not know fails the run, for a test that would run', () => {
  const unknown: Chain = {
    chainid: 5,
    fhevm: 'none',
    runtime: 'remote',
    wallet: false,
  };

  assert.throws(
    () => _resolveLive({ 'test-unknown': fixtureTest({ chains: [unknown] }) }, {}),
    /test-unknown needs the live chain 5, and the engine knows no RPC URL variable for that chain/,
  );
  assert.equal(
    _resolveLive(
      {
        'test-off': fixtureTest({
          skipped: true,
          chains: [unknown],
        }),
      },
      {},
    )[0]?.state,
    'skipped',
  );
});

////////////////////////////////////////////////////////////////////////////////
// Live chains and wallets
////////////////////////////////////////////////////////////////////////////////

const SEPOLIA_FORK: Chain = {
  chainid: 11155111,
  fhevm: 'testnet',
  runtime: 'forge-fork',
};
const MAINNET_FORK: Chain = {
  chainid: 1,
  fhevm: 'mainnet',
  runtime: 'forge-fork',
};
const SEPOLIA_WALLET: Chain = {
  chainid: 11155111,
  fhevm: 'testnet',
  runtime: 'remote',
  wallet: true,
};

/** One test of each kind: no chain, a local chain, a fork, a remote chain read only, a remote chain with a wallet. */
const LIVE_INVENTORY = fixtureInventory({
  'test-plain': fixtureTest(),
  'test-anvil': fixtureTest({ chains: [ANVIL_CHAIN] }),
  'test-fork': fixtureTest({ chains: [SEPOLIA_FORK] }),
  'test-mainnet-fork': fixtureTest({ chains: [MAINNET_FORK] }),
  'test-read': fixtureTest({ chains: [SEPOLIA_CHAIN, MAINNET_FORK] }),
  'test-wallet': fixtureTest({ chains: [SEPOLIA_WALLET] }),
});

/** Every live chain of `LIVE_INVENTORY` has its RPC URL, so that each state says what the filters decide. */
const WITH_EVERY_RPC = {
  ...WITH_SEPOLIA,
  MAINNET_RPC_URL: 'https://mainnet.example.invalid',
};

function _selectedIds(filters: SelectionFilters): readonly string[] {
  const request = {
    ids: [],
    ci: false,
    filters,
  };

  return resolveSelection({
    inventory: LIVE_INVENTORY,
    request,
    environment: WITH_EVERY_RPC,
  })
    .filter((entry: ResolvedTest) => entry.state === 'selected')
    .map((entry: ResolvedTest) => entry.id);
}

test('--live selects the tests with a live chain: a fork or a remote chain', () => {
  assert.deepEqual(_selectedIds({ live: true }), ['test-fork', 'test-mainnet-fork', 'test-read', 'test-wallet']);
});

test('--no-live selects the tests with no live chain, chain-less ones included', () => {
  assert.deepEqual(_selectedIds({ live: false }), ['test-plain', 'test-anvil']);
});

test('--wallet selects the tests with a chain that needs a wallet', () => {
  assert.deepEqual(_selectedIds({ wallet: true }), ['test-wallet']);
});

test('--no-wallet selects the tests with no chain that needs a wallet, a read-only remote chain included', () => {
  assert.deepEqual(_selectedIds({ wallet: false }), [
    'test-plain',
    'test-anvil',
    'test-fork',
    'test-mainnet-fork',
    'test-read',
  ]);
});

test('--live and --no-wallet combine: the live-chain tests that need no funded account', () => {
  assert.deepEqual(
    _selectedIds({
      live: true,
      wallet: false,
    }),
    ['test-fork', 'test-mainnet-fork', 'test-read'],
  );
});

test('--live and --wallet combine with --chain and --match, every filter narrowing', () => {
  assert.deepEqual(
    _selectedIds({
      live: true,
      wallet: false,
      chainId: 1,
    }),
    ['test-mainnet-fork', 'test-read'],
  );
  assert.deepEqual(
    _selectedIds({
      live: true,
      chainId: 11155111,
      wallet: true,
    }),
    ['test-wallet'],
  );
  assert.deepEqual(
    _selectedIds({
      live: true,
      wallet: false,
      match: 'fork',
    }),
    ['test-fork', 'test-mainnet-fork'],
  );
  assert.deepEqual(
    _selectedIds({
      live: false,
      wallet: true,
    }),
    [],
  );
});

test('a filter that is not given restricts nothing', () => {
  assert.deepEqual(
    _selectedIds({
      live: undefined,
      wallet: undefined,
    }),
    [...LIVE_INVENTORY.tests.keys()],
  );
});

////////////////////////////////////////////////////////////////////////////////
// Pinned and latest blocks
////////////////////////////////////////////////////////////////////////////////

const MAINNET_PINNED: Chain = {
  chainid: 1,
  fhevm: 'mainnet',
  runtime: 'forge-fork',
  block: 26493782,
};
const SEPOLIA_TO_FIND: Chain = {
  chainid: 11155111,
  fhevm: 'testnet',
  runtime: 'forge-fork',
  block: null,
};

const BLOCK_INVENTORY = fixtureInventory({
  'test-plain': fixtureTest(),
  'test-anvil': fixtureTest({ chains: [ANVIL_CHAIN] }),
  'test-pinned': fixtureTest({ chains: [MAINNET_PINNED] }),
  'test-latest': fixtureTest({ chains: [MAINNET_FORK] }),
  'test-to-find': fixtureTest({ chains: [SEPOLIA_TO_FIND] }),
  'test-remote': fixtureTest({ chains: [SEPOLIA_CHAIN] }),
  'test-pinned-and-remote': fixtureTest({ chains: [MAINNET_PINNED, SEPOLIA_CHAIN] }),
});

function _selectedByBlock(filters: SelectionFilters): readonly string[] {
  const request = {
    ids: [],
    ci: false,
    filters,
  };

  return resolveSelection({
    inventory: BLOCK_INVENTORY,
    request,
    environment: WITH_EVERY_RPC,
  })
    .filter((entry: ResolvedTest) => entry.state === 'selected')
    .map((entry: ResolvedTest) => entry.id);
}

const N = ['test-plain', 'test-anvil'];
const L = ['test-latest', 'test-to-find', 'test-remote', 'test-pinned-and-remote'];
const P = ['test-pinned'];

/**
 * The IDs of `ids` in inventory order, so that a group union compares with a selection.
 */
function _inOrder(...groups: ReadonlyArray<readonly string[]>): readonly string[] {
  const ids = groups.flat();

  return [...BLOCK_INVENTORY.tests.keys()].filter((id: string) => ids.includes(id));
}

test('the live, latest and pinned flags give each of the seven selections of N, L and P with one flag', () => {
  // N: no live chain. L: a live chain at its latest block, unpinned fork, block to find or remote chain,
  // even next to a pinned fork. P: live chains that are all forks at a pinned block.
  const cases: ReadonlyArray<readonly [SelectionFilters, readonly string[]]> = [
    [{}, _inOrder(N, L, P)],
    [{ live: true }, _inOrder(L, P)],
    [{ latest: true }, _inOrder(L)],
    [{ pinned: false }, _inOrder(N, L)],
    [{ pinned: true }, _inOrder(P)],
    [{ latest: false }, _inOrder(N, P)],
    [{ live: false }, _inOrder(N)],
  ];

  for (const [filters, expected] of cases)
    assert.deepEqual(_selectedByBlock(filters), expected, JSON.stringify(filters));
});

test('--latest and --no-latest split the inventory: each test is in exactly one', () => {
  const latest = _selectedByBlock({ latest: true });
  const rest = _selectedByBlock({ latest: false });

  assert.deepEqual([...latest, ...rest].sort(), [...BLOCK_INVENTORY.tests.keys()].sort());
  assert.deepEqual(
    latest.filter((id: string) => rest.includes(id)),
    [],
  );
});

test('a redundant combination selects what its narrowest flag selects', () => {
  assert.deepEqual(
    _selectedByBlock({
      live: true,
      latest: true,
    }),
    _inOrder(L),
  );
  assert.deepEqual(
    _selectedByBlock({
      live: true,
      latest: false,
    }),
    _inOrder(P),
  );
  assert.deepEqual(
    _selectedByBlock({
      live: true,
      pinned: false,
    }),
    _inOrder(L),
  );
  assert.deepEqual(
    _selectedByBlock({
      latest: false,
      pinned: false,
    }),
    _inOrder(N),
  );
  assert.deepEqual(
    _selectedByBlock({
      latest: true,
      chainId: 1,
    }),
    ['test-latest', 'test-pinned-and-remote'],
  );
});

test('a combination that no test can match fails the run, and says why', () => {
  const contradictions: ReadonlyArray<readonly [SelectionFilters, RegExp]> = [
    [
      {
        latest: true,
        pinned: true,
      },
      /--latest and --pinned select no test/,
    ],
    [
      {
        latest: true,
        live: false,
      },
      /--latest and --no-live select no test/,
    ],
    [
      {
        pinned: true,
        live: false,
      },
      /--pinned and --no-live select no test/,
    ],
  ];

  for (const [filters, reason] of contradictions) assert.throws(() => _selectedByBlock(filters), reason);
});
