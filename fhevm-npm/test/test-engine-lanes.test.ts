import type { TestContext } from 'node:test';
import type { Chain, InventoryEntry, NodeChain, Test } from '../base/test-engine/inventory.ts';
import type { Lane, Shard } from '../base/test-engine/lanes.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPorts, generateLanes, laneLines, parseShard } from '../base/test-engine/lanes.ts';
import { RUN_FAILURE_EXIT_STATUS } from '../base/test-engine/exit-status.ts';
import { fixedPortsOfSpec, portsOfSpec } from '../base/test-engine/port-spec.ts';
import {
  ANVIL_CHAIN,
  captureEngine,
  fixtureInventory,
  fixtureTest,
  withEnvironment,
  writeFixtureRepository,
} from './test-engine-fixtures.ts';

/**
 * A test with one node chain for each given port. `undefined` is a chain that states 0.
 */
function _entry(id: string, ...ports: ReadonlyArray<number | string | undefined>): InventoryEntry {
  const chains = ports.map((port: string | number | undefined): NodeChain =>
    port === undefined
      ? ANVIL_CHAIN
      : {
          ...ANVIL_CHAIN,
          port,
        },
  );

  return {
    id,
    test: fixtureTest({ chains }),
  };
}

type Duration = NonNullable<Test['duration']>;

/**
 * A test that states a duration, and the given ports.
 */
function _timed(id: string, duration: Duration, ...ports: readonly number[]): InventoryEntry {
  const entry = _entry(id, ...ports);

  return {
    id,
    test: {
      ...entry.test,
      duration,
    },
  };
}

type LanesInput = {
  readonly entries: readonly InventoryEntry[];
  readonly maximum: number;
  readonly liveChainLanes?: number;
  readonly shard?: Shard;
};

/**
 * The IDs of each lane, in the order of the lanes.
 */
function _lanesOf(input: LanesInput): ReadonlyArray<readonly string[]> {
  return generateLanes(input).map(_idsOf);
}

function _idsOf(lane: Lane): readonly string[] {
  return lane.entries.map((item: InventoryEntry) => item.id);
}

////////////////////////////////////////////////////////////////////////////////
// Groups
////////////////////////////////////////////////////////////////////////////////

test('tests that state the same fixed port share a lane, in the order of the inventory', () => {
  const entries = [_entry('test-a', 8545), _entry('test-b', 8546), _entry('test-c', 8545)];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 10,
    }),
    [['test-a', 'test-c'], ['test-b']],
  );
});

test('a test that states no fixed port has a group of its own, also with 0', () => {
  const entries = [_entry('test-a'), _entry('test-b', undefined), _entry('test-c', 8545), _entry('test-d', '0,0')];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 10,
    }),
    [['test-a'], ['test-b'], ['test-c'], ['test-d']],
  );
});

test('a test with two ports links the tests of both: they all share one lane', () => {
  const entries = [
    _entry('test-a', 8545),
    _entry('test-b', 8546),
    _entry('test-both', 8546, 8545),
    _entry('test-c', 8547),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 10,
    }),
    [['test-a', 'test-b', 'test-both'], ['test-c']],
  );
});

test('a later test of a linked group joins the same lane, whichever port it states', () => {
  const entries = [
    _entry('test-a', 1),
    _entry('test-b', 2),
    _entry('test-link', 1, 2),
    _entry('test-c', 2),
    _entry('test-d', 1),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 10,
    }),
    [['test-a', 'test-b', 'test-link', 'test-c', 'test-d']],
  );
});

test('a range and a list state every port they name', () => {
  const entries = [
    _entry('test-range', '8550-8699'),
    _entry('test-inside', 8600),
    _entry('test-list', '8700,8545'),
    _entry('test-shared', 8545),
    _entry('test-apart', 8546),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 10,
    }),
    [['test-range', 'test-inside'], ['test-list', 'test-shared'], ['test-apart']],
  );
});

////////////////////////////////////////////////////////////////////////////////
// Live chains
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

function _live(id: string, ...chains: readonly Chain[]): InventoryEntry {
  return {
    id,
    test: fixtureTest({ chains }),
  };
}

test('the tests that use a live chain share one lane, whatever the chain, and no other test joins them', () => {
  const entries = [
    _entry('local-a'),
    _live('fork-sepolia', SEPOLIA_FORK),
    _entry('local-b'),
    _live('fork-mainnet', MAINNET_FORK),
    _live('wallet-sepolia', SEPOLIA_WALLET),
    _entry('local-c'),
  ];
  const lanes = generateLanes({
    entries,
    maximum: 4,
  });

  // The three tests on a live chain are one group, the heaviest one, so they are lane 1.
  assert.deepEqual(lanes.map(_idsOf), [
    ['fork-sepolia', 'fork-mainnet', 'wallet-sepolia'],
    ['local-a'],
    ['local-b'],
    ['local-c'],
  ]);
  assert.deepEqual(
    lanes.map((lane: Lane) => lane.liveChains),
    [true, false, false, false],
  );
  assert.equal(laneLines(lanes)[0], 'lane 1  live chains  fork-sepolia -> fork-mainnet -> wallet-sepolia');
});

test('a test that uses a live chain and states a fixed port links the two groups', () => {
  const both: InventoryEntry = {
    id: 'both',
    test: fixtureTest({
      chains: [
        SEPOLIA_FORK,
        {
          ...ANVIL_CHAIN,
          port: 8545,
        },
      ],
    }),
  };
  const lanes = generateLanes({
    entries: [_entry('on-the-port', 8545), both, _live('fork', MAINNET_FORK)],
    maximum: 4,
  });

  assert.deepEqual(lanes.map(_idsOf), [['on-the-port', 'both', 'fork']]);
  assert.equal(laneLines(lanes)[0], 'lane 1  port 8545, live chains  on-the-port -> both -> fork');
});

test('a run can let the tests on live chains use several lanes, dealt in the order of the inventory', () => {
  const forks = ['a', 'b', 'c', 'd', 'e'].map((name: string) => _live(`fork-${name}`, SEPOLIA_FORK));

  // Two lanes: the first, third and fifth test share one, the second and the fourth the other.
  assert.deepEqual(
    _lanesOf({
      entries: forks,
      maximum: 4,
      liveChainLanes: 2,
    }),
    [
      ['fork-a', 'fork-c', 'fork-e'],
      ['fork-b', 'fork-d'],
    ],
  );
  // As many as there are tests: none conflicts with another, up to the maximum of lanes.
  assert.equal(
    generateLanes({
      entries: forks,
      maximum: 8,
      liveChainLanes: 5,
    }).length,
    5,
  );
  assert.deepEqual(
    _lanesOf({
      entries: forks,
      maximum: 8,
      liveChainLanes: 1,
    }),
    [forks.map((fork: InventoryEntry) => fork.id)],
  );
  assert.throws(
    () =>
      generateLanes({
        entries: forks,
        maximum: 4,
        liveChainLanes: 0,
      }),
    /lanes for live chains is a whole number/,
  );
});

test('tests that send transactions on the same chain share a lane, whatever the lanes for live chains', () => {
  const mainnetWallet: Chain = {
    chainid: 1,
    fhevm: 'mainnet',
    runtime: 'remote',
    wallet: true,
  };
  const entries = [
    _live('wallet-a', SEPOLIA_WALLET),
    _live('fork-a', SEPOLIA_FORK),
    _live('wallet-b', SEPOLIA_WALLET),
    _live('wallet-mainnet', mainnetWallet),
    _live('reads', {
      ...SEPOLIA_WALLET,
      wallet: false,
    }),
  ];
  const lanes = _lanesOf({
    entries,
    maximum: 8,
    liveChainLanes: 5,
  });

  // Each test has its own share of the live chains, so only the funded account of Sepolia links two of them.
  assert.deepEqual(lanes, [['wallet-a', 'wallet-b'], ['fork-a'], ['wallet-mainnet'], ['reads']]);
});

////////////////////////////////////////////////////////////////////////////////
// Shards
////////////////////////////////////////////////////////////////////////////////

/**
 * The IDs of each shard of a selection, in the order of the shards.
 */
function _shardsOf(input: LanesInput & { readonly count: number }): ReadonlyArray<readonly string[]> {
  return Array.from({ length: input.count }, (_: unknown, index: number) => {
    const lanes = generateLanes({
      ...input,
      shard: {
        number: index + 1,
        count: input.count,
      },
    });

    return lanes.flatMap(_idsOf).sort();
  });
}

test('a selection is split by weight: each test goes to the shard with the lowest weight so far', () => {
  const entries = [
    _timed('very-slow-a', 'very-slow'),
    _timed('fast-1', 'fast'),
    _timed('very-slow-b', 'very-slow'),
    _timed('slow', 'slow'),
    _timed('fast-2', 'fast'),
    _timed('fast-3', 'fast'),
  ];

  // The heaviest tests go first, one to each shard. The fast ones then fill the lightest shard.
  assert.deepEqual(
    _shardsOf({
      entries,
      maximum: 4,
      count: 3,
    }),
    [['very-slow-a'], ['very-slow-b'], ['fast-1', 'fast-2', 'fast-3', 'slow']],
  );
});

test('every test of a selection is in exactly one shard, and one shard of one is the whole selection', () => {
  const entries = [_entry('a', 1), _entry('b', 1), _entry('c'), _live('d', SEPOLIA_FORK), _entry('e', 2), _entry('f')];
  const all = entries.map((item: InventoryEntry) => item.id).sort();

  for (const count of [1, 2, 3, 4, 9]) {
    const shards = _shardsOf({
      entries,
      maximum: 2,
      count,
    });

    assert.deepEqual(shards.flat().sort(), all, `${count} shards: each test once`);
  }

  assert.deepEqual(
    _shardsOf({
      entries,
      maximum: 2,
      count: 1,
    }),
    [all],
  );
  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    _lanesOf({
      entries,
      maximum: 2,
      shard: {
        number: 1,
        count: 1,
      },
    }),
  );
});

test('tests that share a port can go to two shards: each machine has its own ports', () => {
  const entries = [
    _timed('a', 'slow', 8545),
    _timed('b', 'slow', 8545),
    _timed('c', 'slow', 8545),
    _timed('d', 'slow', 8545),
  ];

  assert.deepEqual(
    _shardsOf({
      entries,
      maximum: 4,
      count: 2,
    }),
    [
      ['a', 'c'],
      ['b', 'd'],
    ],
  );
  // In one shard, the tests on the port still share a lane.
  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 4,
      shard: {
        number: 1,
        count: 2,
      },
    }),
    [['a', 'c']],
  );
});

test('tests that use a live chain stay in one shard, since every machine uses the same key', () => {
  const forks = ['a', 'b', 'c', 'd'].map((name: string) => _live(`fork-${name}`, SEPOLIA_FORK));
  const entries = [...forks, _entry('local-1'), _entry('local-2')];

  assert.deepEqual(
    _shardsOf({
      entries,
      maximum: 4,
      count: 3,
    }),
    [['fork-a', 'fork-b', 'fork-c', 'fork-d'], ['local-1'], ['local-2']],
  );
  // With two lanes for live chains, each share stays whole, and the two shares can go to two shards.
  assert.deepEqual(
    _shardsOf({
      entries: forks,
      maximum: 4,
      count: 2,
      liveChainLanes: 2,
    }),
    [
      ['fork-a', 'fork-c'],
      ['fork-b', 'fork-d'],
    ],
  );
});

test('tests that send transactions on the same chain stay in one shard, whatever the lanes for live chains', () => {
  const entries = [_live('wallet-a', SEPOLIA_WALLET), _live('wallet-b', SEPOLIA_WALLET), _live('fork', SEPOLIA_FORK)];
  const shards = _shardsOf({
    entries,
    maximum: 4,
    count: 3,
    liveChainLanes: 3,
  });

  assert.deepEqual(shards, [['wallet-a', 'wallet-b'], ['fork'], []]);
});

test('an empty shard has no lane, and a shard that is not one of the shards is rejected', () => {
  const entries = [_entry('only')];

  assert.deepEqual(
    generateLanes({
      entries,
      maximum: 4,
      shard: {
        number: 2,
        count: 3,
      },
    }),
    [],
  );

  for (const shard of [
    {
      number: 0,
      count: 3,
    },
    {
      number: 4,
      count: 3,
    },
    {
      number: 1,
      count: 0,
    },
    {
      number: 1.5,
      count: 3,
    },
  ]) {
    assert.throws(
      () =>
        generateLanes({
          entries,
          maximum: 4,
          shard,
        }),
      /whole number/,
    );
  }

  assert.deepEqual(parseShard('2/3'), {
    number: 2,
    count: 3,
  });
  assert.throws(() => parseShard('2'), /A shard is written k\/n, as in 2\/3/);
  assert.throws(() => parseShard('4/3'), /from 1 to 3/);
});

////////////////////////////////////////////////////////////////////////////////
// The maximum
////////////////////////////////////////////////////////////////////////////////

test('with no more groups than the maximum, each group is a lane, and the heaviest is lane 1', () => {
  const entries = [_entry('test-d'), _entry('test-a', 1), _entry('test-b', 1), _entry('test-c', 1), _entry('test-e')];
  const lanes = generateLanes({
    entries,
    maximum: 5,
  });

  assert.deepEqual(lanes.map(_idsOf), [['test-a', 'test-b', 'test-c'], ['test-d'], ['test-e']]);
  assert.deepEqual(
    lanes.map((lane: Lane) => lane.number),
    [1, 2, 3],
    'the lanes that got no group do not exist',
  );
});

test('with more groups than the maximum, each group goes whole into the lane with the lowest weight', () => {
  // The example of the specification: A, B and C state one port, and D, E, F, G state none.
  const entries = [_entry('A', 1), _entry('B', 1), _entry('C', 1), _entry('D'), _entry('E'), _entry('F'), _entry('G')];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    [
      ['A', 'B', 'C', 'G'],
      ['D', 'E', 'F'],
    ],
  );
});

test('at equal weight, the group whose first test comes earlier goes first', () => {
  const entries = [
    _entry('E'),
    _entry('C', 2),
    _entry('A', 1),
    _entry('D', 2),
    _entry('B', 1),
    _entry('F'),
    _entry('G'),
  ];

  // The groups {C, D} and {A, B} have two tests each, and C comes before A in the inventory.
  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    [
      ['E', 'C', 'D', 'G'],
      ['A', 'B', 'F'],
    ],
  );
});

////////////////////////////////////////////////////////////////////////////////
// Weights
////////////////////////////////////////////////////////////////////////////////

test('a slow test weighs 20 fast ones, and a very slow test 60', () => {
  const fast = Array.from({ length: 21 }, (_: unknown, index: number) => _timed(`fast-${index + 1}`, 'fast'));

  // The slow test is the heaviest group, so it is lane 1. Twenty fast tests bring lane 2 to its weight,
  // and at equal weight the next one goes to the lane with the lowest number.
  const [first, second] = _lanesOf({
    entries: [...fast, _timed('slow', 'slow')],
    maximum: 2,
  });
  assert.deepEqual(first, ['fast-21', 'slow']);
  assert.equal(second?.length, 20);

  // Three slow tests bring lane 2 to the weight of the very slow one, so the last test goes to lane 1.
  const entries = [_timed('very-slow', 'very-slow'), _timed('a', 'slow'), _timed('b', 'slow'), _timed('c', 'slow')];
  assert.deepEqual(
    _lanesOf({
      entries: [...entries, _timed('last', 'fast')],
      maximum: 2,
    }),
    [
      ['very-slow', 'last'],
      ['a', 'b', 'c'],
    ],
  );
});

test('a test that states no duration weighs as much as a slow one', () => {
  const entries = [_entry('unknown'), _timed('slow', 'slow'), _timed('fast-1', 'fast'), _timed('fast-2', 'fast')];

  // Both heavy tests weigh 20: the earlier one is lane 1. The fast ones then fill lane 1, then lane 2.
  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    [
      ['unknown', 'fast-1'],
      ['slow', 'fast-2'],
    ],
  );
});

test('a group weighs the sum of its tests: a heavy group goes before a larger light one', () => {
  const light = [_timed('l-1', 'fast', 1), _timed('l-2', 'fast', 1), _timed('l-3', 'fast', 1)];
  const heavy = [_timed('h-1', 'slow', 2), _timed('h-2', 'fast', 2)];

  // The heavy group has fewer tests and weighs 21 against 3, so it is lane 1.
  assert.deepEqual(
    _lanesOf({
      entries: [...light, ...heavy],
      maximum: 2,
    }),
    [
      ['h-1', 'h-2'],
      ['l-1', 'l-2', 'l-3'],
    ],
  );
});

////////////////////////////////////////////////////////////////////////////////
// The order of a lane
////////////////////////////////////////////////////////////////////////////////

/**
 * A test that states a duration, and the resources it reads and writes.
 */
function _using(id: string, duration: Duration, resources: Pick<Test, 'read' | 'write'>): InventoryEntry {
  return {
    id,
    test: fixtureTest({
      duration,
      ...resources,
    }),
  };
}

test('a test that writes a resource joins the lane of the heaviest test that reads it, and runs after it', () => {
  // The case of CI. In another lane, the writer would ask for the resource while the very slow reader
  // holds it, and a waiting writer makes every later reader wait too: here, fast-reader. In the lane
  // of the reader, the writer asks only when the reader has ended, and the short readers have ended too.
  const entries = [
    _using('reader', 'very-slow', { read: ['folder'] }),
    _using('writer', 'slow', { write: ['folder'] }),
    _timed('fast-1', 'fast'),
    _using('fast-reader', 'fast', { read: ['folder'] }),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    [
      ['reader', 'writer'],
      ['fast-1', 'fast-reader'],
    ],
  );
});

test('between readers of equal weight, a writer joins the one that comes first in the inventory', () => {
  const entries = [
    _using('first-reader', 'slow', { read: ['folder'] }),
    _using('second-reader', 'slow', { read: ['folder'] }),
    _using('writer', 'fast', { write: ['folder'] }),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
    }),
    [['first-reader', 'writer'], ['second-reader']],
  );
});

test('a test that writes two resources links the heaviest reader of each in one lane', () => {
  const entries = [
    _using('reader-a', 'very-slow', { read: ['a'] }),
    _using('reader-b', 'very-slow', { read: ['b'] }),
    _using('writer', 'slow', { write: ['a', 'b'] }),
    _timed('other', 'fast'),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
    }),
    [['reader-a', 'reader-b', 'writer'], ['other']],
  );
});

test('a reader that uses a live chain does not take the writers into the lane of the live chains', () => {
  // The lane of the live chains runs its tests one after the other: a writer there would wait for all.
  const entries = [
    {
      id: 'fork-reader',
      test: fixtureTest({
        chains: [SEPOLIA_FORK],
        duration: 'slow',
        read: ['folder'],
      }),
    },
    _using('writer', 'fast', { write: ['folder'] }),
    _timed('other', 'fast'),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
    }),
    [['fork-reader'], ['writer'], ['other']],
  );
});

test('in a shard, a writer joins the heaviest reader of its own shard', () => {
  // Each machine has its own copy of the workspace: a reader in another shard never meets the writer.
  const entries = [
    _using('heavy-reader', 'very-slow', { read: ['folder'] }),
    _using('shard-reader', 'slow', { read: ['folder'] }),
    _timed('x', 'slow'),
    _using('writer', 'fast', { write: ['folder'] }),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
      shard: {
        number: 1,
        count: 2,
      },
    }),
    [['heavy-reader']],
  );
  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
      shard: {
        number: 2,
        count: 2,
      },
    }),
    [['shard-reader', 'writer'], ['x']],
  );
});

test('a reader of two resources joins the writers of one of them only, the first written in the inventory', () => {
  // Joined to both, it would put the two writers in one lane, one after the other.
  const entries = [
    _using('reader', 'slow', { read: ['a', 'b'] }),
    _using('writer-a', 'slow', { write: ['a'] }),
    _using('writer-b', 'slow', { write: ['b'] }),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 3,
    }),
    [['reader', 'writer-a'], ['writer-b']],
  );
});

test('a reader that writes another resource still runs before the writers it joined', () => {
  const entries = [
    _using('writer', 'fast', { write: ['a'] }),
    _using('reader', 'very-slow', {
      read: ['a'],
      write: ['b'],
    }),
    _timed('x', 'fast'),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 2,
    }),
    [['reader', 'writer'], ['x']],
  );
});

test('the tests of a lane that write a resource keep the order of the inventory between them', () => {
  const entries = [
    _using('writer-b', 'fast', { write: ['b'] }),
    _using('writer-a', 'fast', { write: ['a'] }),
    _timed('other', 'fast'),
    _using('writer-b-again', 'fast', { write: ['b'] }),
  ];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 1,
    }),
    [['other', 'writer-b', 'writer-a', 'writer-b-again']],
  );
});

test('a maximum of 1 gives one lane, with every test in the order of the inventory', () => {
  const entries = [_entry('test-c'), _entry('test-a', 9), _entry('test-d', 8), _entry('test-b', 9), _entry('test-e')];

  assert.deepEqual(
    _lanesOf({
      entries,
      maximum: 1,
    }),
    [['test-c', 'test-a', 'test-d', 'test-b', 'test-e']],
  );
});

test('the lanes depend on the tests, their order and the maximum alone', () => {
  const entries = [
    _entry('E'),
    _entry('C', 2),
    _entry('A', 1),
    _entry('D', 2),
    _entry('B', 1),
    _entry('F'),
    _entry('G', '0'),
  ];

  for (const maximum of [1, 2, 3, 4, 7, 20]) {
    const lanes = generateLanes({
      entries,
      maximum,
    });
    const ids = lanes.flatMap(_idsOf);

    assert.deepEqual(
      generateLanes({
        entries,
        maximum,
      }),
      lanes,
      `maximum ${maximum}: the same lanes, each time`,
    );
    assert.ok(lanes.length <= maximum, `maximum ${maximum}: no more lanes than the maximum`);
    assert.deepEqual([...ids].sort(), ['A', 'B', 'C', 'D', 'E', 'F', 'G'], `maximum ${maximum}: each test once`);
  }
});

test('no test runs, no lane; and a maximum that is no whole number from 1 is rejected', () => {
  assert.deepEqual(
    generateLanes({
      entries: [],
      maximum: 4,
    }),
    [],
  );

  for (const maximum of [0, -1, 1.5, Number.NaN]) {
    assert.throws(
      () =>
        generateLanes({
          entries: [_entry('test-a')],
          maximum,
        }),
      /whole number, 1 or more/,
    );
  }
});

test('laneLines shows the number of a lane, its ports, and the order of its tests', () => {
  const lanes = generateLanes({
    entries: [_entry('test-a', '8550-8699'), _entry('test-b'), _entry('test-c', 8600), _entry('test-d', '8700,8545')],
    maximum: 10,
  });

  assert.deepEqual(laneLines(lanes), [
    'lane 1  port 8550-8699  test-a -> test-c',
    'lane 2  no shared resource  test-b',
    'lane 3  port 8545,8700  test-d',
  ]);
});

////////////////////////////////////////////////////////////////////////////////
// Port texts
////////////////////////////////////////////////////////////////////////////////

test('portsOfSpec reads the three formats, with 0 as one port or as an entry of a list', () => {
  assert.deepEqual(portsOfSpec(8545), [8545]);
  assert.deepEqual(portsOfSpec('8545-8548'), [8545, 8546, 8547, 8548]);
  assert.deepEqual(portsOfSpec('8545,9000,8547'), [8545, 9000, 8547]);
  assert.deepEqual(portsOfSpec(0), [0]);
  assert.deepEqual(portsOfSpec('0,0,0'), [0, 0, 0]);
  assert.deepEqual(portsOfSpec('8545,0'), [8545, 0]);
  assert.deepEqual(portsOfSpec(32767), [32767]);
  assert.deepEqual(fixedPortsOfSpec('8545,0,0,8546'), [8545, 8546]);
});

test('a list can hold ranges, and its ports keep the order of the text', () => {
  assert.deepEqual(portsOfSpec('8545,0,8550-8552'), [8545, 0, 8550, 8551, 8552]);
  assert.deepEqual(portsOfSpec('8716-8718,8701-8702'), [8716, 8717, 8718, 8701, 8702], 'never sorted');
  assert.equal(portsOfSpec('8701-8713,8716-8726').length, 24);
});

test('portsOfSpec rejects a range with 0, a fixed port named twice or too high, and anything else', () => {
  const invalid = ['', '0-5', '8545-0', '8548-8545', '8545,8545', '32768', '8545,40000', '8545-', 'a-b', '1-2-3'];
  const twice = ['8545-8550,8548', '8545-8550,8550-8555', '8600,8545-8700'];

  for (const spec of [...invalid, ...twice, '8545,0-5', '8545,,8546', '8545, 8546', -1, 1.5]) {
    assert.throws(() => portsOfSpec(spec), /port/, String(spec));
  }
});

test('checkPorts names every test whose ports break a rule that the schema cannot check', () => {
  /**
   * A chain whose test starts its own nodes can state several ports. A chain whose node the engine starts cannot.
   */
  const own = (port: number | string): Chain => ({
    ...ANVIL_CHAIN,
    startedBy: 'test',
    port,
  });
  const inventory = fixtureInventory({
    'test-sound': fixtureTest({
      chains: [
        own(8545),
        own('0,0'),
        {
          ...ANVIL_CHAIN,
          port: 8600,
        },
      ],
    }),
    'test-twice': fixtureTest({ chains: [own(8545), own('8540-8550')] }),
    'test-several': fixtureTest({
      chains: [
        {
          ...ANVIL_CHAIN,
          startedBy: 'runner',
          port: '8600-8601',
        },
      ],
    }),
    'test-reversed': fixtureTest({ chains: [own('8550-8540')] }),
  });

  assert.throws(
    () => {
      checkPorts(inventory);
    },
    (error: Error) => {
      assert.match(error.message, /test-twice: the fixed port 8545 comes twice across its chains/);
      assert.match(error.message, /test-several: a chain with "startedBy": "runner" states several ports/);
      assert.match(error.message, /test-reversed: .*is not a range/);
      assert.doesNotMatch(error.message, /test-sound/);
      return true;
    },
  );
});

////////////////////////////////////////////////////////////////////////////////
// The lanes command
////////////////////////////////////////////////////////////////////////////////

test('the lanes command prints the lanes of the selection, as text and as JSON', async (context: TestContext) => {
  const withPort = (port: number): NodeChain => ({
    ...ANVIL_CHAIN,
    port,
  });
  const repository = writeFixtureRepository({
    context,
    inventory: {
      $schema: './ALL_TESTS.schema.json',
      'test-free': fixtureTest(),
      'test-a': fixtureTest({ chains: [withPort(8545)] }),
      'test-b': fixtureTest({ chains: [withPort(8545)] }),
      'test-local': fixtureTest({
        ci: false,
        chains: [withPort(8545)],
      }),
      'test-skipped': fixtureTest({
        skipped: true,
        chains: [withPort(8545)],
      }),
    },
  });
  const argv = ['lanes', '--root', repository.root, '--ci', '--max-lanes'];

  const text = await captureEngine({
    context,
    argv: [...argv, '4'],
  });
  const json = await captureEngine({
    context,
    argv: [...argv, '4', '--json'],
  });
  const serial = await captureEngine({
    context,
    argv: [...argv, '1'],
  });

  // A test that the run would not run, skipped or not selected, is in no lane.
  assert.equal(text.status, 0);
  assert.deepEqual(text.stdout, ['lane 1  port 8545  test-a -> test-b', 'lane 2  no shared resource  test-free']);
  assert.deepEqual(JSON.parse(json.stdout.join('\n')), [
    {
      lane: 1,
      ports: [8545],
      liveChains: false,
      ids: ['test-a', 'test-b'],
    },
    {
      lane: 2,
      ports: [],
      liveChains: false,
      ids: ['test-free'],
    },
  ]);
  assert.deepEqual(serial.stdout, ['lane 1  port 8545  test-free -> test-a -> test-b']);
});

test('the lanes for live chains come from the option, then from the variable, then are one', async (context: TestContext) => {
  const fork: Chain = {
    chainid: 11155111,
    fhevm: 'testnet',
    runtime: 'forge-fork',
  };
  const repository = writeFixtureRepository({
    context,
    inventory: {
      $schema: './ALL_TESTS.schema.json',
      'test-fork-a': fixtureTest({
        ci: false,
        chains: [fork],
      }),
      'test-fork-b': fixtureTest({
        ci: false,
        chains: [fork],
      }),
    },
  });
  const argv = ['lanes', '--root', repository.root, '--max-lanes', '4'];
  const one = ['lane 1  live chains  test-fork-a -> test-fork-b'];
  const two = ['lane 1  live chains  test-fork-a', 'lane 2  live chains  test-fork-b'];

  withEnvironment({
    context,
    variables: {
      SEPOLIA_RPC_URL: 'https://sepolia.example.invalid',
      FHEVM_TEST_LIVE_CHAIN_LANES: '',
    },
  });
  assert.deepEqual(
    (
      await captureEngine({
        context,
        argv,
      })
    ).stdout,
    one,
  );
  assert.deepEqual(
    (
      await captureEngine({
        context,
        argv: [...argv, '--live-chain-lanes', '2'],
      })
    ).stdout,
    two,
  );

  withEnvironment({
    context,
    variables: { FHEVM_TEST_LIVE_CHAIN_LANES: '2' },
  });
  assert.deepEqual(
    (
      await captureEngine({
        context,
        argv,
      })
    ).stdout,
    two,
  );
  assert.deepEqual(
    (
      await captureEngine({
        context,
        argv: [...argv, '--live-chain-lanes', '1'],
      })
    ).stdout,
    one,
  );

  withEnvironment({
    context,
    variables: { FHEVM_TEST_LIVE_CHAIN_LANES: 'many' },
  });

  const wrong = await captureEngine({
    context,
    argv,
  });

  assert.equal(wrong.status, RUN_FAILURE_EXIT_STATUS);
  assert.match(wrong.stderr, /FHEVM_TEST_LIVE_CHAIN_LANES is 'many', and must be a whole number, 1 or more\./);
});

test('the shards command prints which tests each machine runs, as text and as JSON', async (context: TestContext) => {
  const repository = writeFixtureRepository({
    context,
    inventory: {
      $schema: './ALL_TESTS.schema.json',
      'test-long': fixtureTest({ duration: 'very-slow' }),
      'test-a': fixtureTest({ duration: 'fast' }),
      'test-b': fixtureTest({ duration: 'fast' }),
      'test-off': fixtureTest({ skipped: true }),
    },
  });
  const argv = ['shards', '3', '--root', repository.root];

  const text = await captureEngine({
    context,
    argv,
  });
  const json = await captureEngine({
    context,
    argv: [...argv, '--json'],
  });
  const named = await captureEngine({
    context,
    argv: ['shards', '2', 'test-a', 'test-b', '--root', repository.root],
  });

  // A skipped test is in no shard. The two fast tests weigh less than the long one, and take the free shards.
  assert.deepEqual(text.stdout, [
    'shard 1 of 3  1 test(s)  test-long',
    'shard 2 of 3  1 test(s)  test-a',
    'shard 3 of 3  1 test(s)  test-b',
  ]);
  assert.deepEqual(JSON.parse(json.stdout.join('\n')), [
    {
      shard: 1,
      ids: ['test-long'],
    },
    {
      shard: 2,
      ids: ['test-a'],
    },
    {
      shard: 3,
      ids: ['test-b'],
    },
  ]);
  assert.deepEqual(named.stdout, ['shard 1 of 2  1 test(s)  test-a', 'shard 2 of 2  1 test(s)  test-b']);

  const more = await captureEngine({
    context,
    argv: ['shards', '2', 'test-a', '--root', repository.root],
  });
  const wrong = await captureEngine({
    context,
    argv: ['shards', 'two', '--root', repository.root],
  });

  assert.deepEqual(more.stdout, ['shard 1 of 2  1 test(s)  test-a', 'shard 2 of 2  no test']);
  assert.equal(wrong.status, RUN_FAILURE_EXIT_STATUS);
  assert.match(wrong.stderr, /The number of shards is a whole number, 1 or more: 'two' is not\./);
});

test('the maximum of lanes is required, and must be a whole number from 1', async (context: TestContext) => {
  const repository = writeFixtureRepository({
    context,
    inventory: {
      $schema: './ALL_TESTS.schema.json',
      'test-a': fixtureTest(),
    },
  });

  for (const command of ['lanes', 'run']) {
    const without = await captureEngine({
      context,
      argv: [command, '--root', repository.root],
    });
    const zero = await captureEngine({
      context,
      argv: [command, '--root', repository.root, '--max-lanes', '0'],
    });

    assert.equal(without.status, RUN_FAILURE_EXIT_STATUS, command);
    assert.match(without.stderr, /required option '--max-lanes <n>' not specified/);
    assert.equal(zero.status, RUN_FAILURE_EXIT_STATUS, command);
    assert.match(zero.stderr, /A maximum of lanes is a whole number, 1 or more/);
  }
});
