---
title: Measure HCU
description: Read what a call cost in HCU with resetHCU, lastHCU and getHCU, and lift the HCU caps of the stack in a test.
---

# Measure HCU

Each FHE operation costs homomorphic complexity units
([HCU](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)). The protocol caps the HCU of a block, of
a transaction, and of a chain of dependent operations in a transaction (the depth). In a test, read the HCU of a call
the way you read its gas, and lift a cap when the setup of the test hits it.

> [!NOTE]
> `lastHCU`, `resetHCU` and `getHCU` need a stack that `@fhevm/forge` deployed: the local stack, or a stack that the
> library deployed on a node. On another stack, each of these functions reverts with an error that says so.

## Measure one call

`lastHCU()` returns an `FhevmHCUMeter` with two fields: `transaction`, the HCU of the whole transaction, and
`maxHandle`, the HCU of the deepest chain of dependent operations. The depth cap applies to `maxHandle`. Import the
struct from `@fhevm/forge/IFhevm.sol`, and read the meter after the call:

<!-- source: test/testFhevm/DisableHCUDepthLimit.t.sol#lastHCU -->

```solidity
function test_lastHCUReadsWhatTheCallCost() public {
    chain.run(10);

    FhevmHCUMeter memory hcu = lastHCU();

    assertGt(hcu.transaction, 0, "the transaction metered something");
    assertGt(hcu.maxHandle, 0, "and so did its deepest handle");
    assertLe(hcu.maxHandle, hcu.transaction, "one chain cannot cost more than the whole transaction");
}
```

`lastHCU()` returns what the last call cost: the HCU of the whole transaction, and of the deepest chain of operations in
the transaction. Here `chain.run(10)` makes 10 dependent additions.

```sh
forge test --match-path test/testFhevm/DisableHCUDepthLimit.t.sol --match-test '^test_lastHCUReadsWhatTheCallCost\('
```

## Reset the meter between calls

A forge test function runs as one transaction. The meter clears at the first FHE operation of the test, and then adds
the HCU of every later call. Without a reset, the reading after the second call includes the first call. Call
`resetHCU()` before each call that you measure:

<!-- source: test/internal/ResetHCU.t.sol#resetBetweenCalls -->

```solidity
function test_aResetMakesEachCallMeasurableOnItsOwn() public {
    _increment(1); // warm-up: initialises the counter, so the measured calls do equal work

    resetHCU();
    _increment(1);
    uint256 first = lastHCU().transaction;

    resetHCU();
    _increment(1);
    uint256 second = lastHCU().transaction;

    assertGt(first, 0, "something was measured");
    assertEq(second, first, "the same work costs the same, once each is measured alone");
}
```

Reset the meter before each call that you measure, and the same work costs the same. The first `_increment` is a
warm-up: on a new counter, the first increment also encrypts the initial zero of `_count`, so the first call costs more
than the next ones.

```sh
forge test --match-path test/internal/ResetHCU.t.sol --match-test '^test_aResetMakesEachCallMeasurableOnItsOwn\('
```

## Read the cost of one value

`getHCU(value)` returns the HCU that the stack recorded for one handle. `lastHCU` loses its readings at the end of the
transaction, and `resetHCU` clears them. The reading of `getHCU` stays with the handle:

<!-- source: test/internal/GetHCU.t.sol#perHandle -->

```solidity
function test_eachValueKeepsItsOwnCost() public {
    euint32 first = _mint32(1);
    uint256 costOfFirst = getHCU(first);

    euint32 second = _mint32(2);

    assertEq(getHCU(first), costOfFirst, "the first value's cost did not move");
    assertGt(getHCU(second), 0, "and the second has one of its own");
}
```

`getHCU(handle)` returns what the computation of one value cost. The cost of a value does not change when the test
computes other values.

```sh
forge test --match-path test/internal/GetHCU.t.sol --match-test '^test_eachValueKeepsItsOwnCost\('
```

Zero does not mean free: every FHE operation costs HCU. `getHCU` returns 0 for a handle that the stack did not compute,
for example a handle that a forked chain held before the fork:

<!-- source: test/internal/GetHCU.t.sol#notFromHere -->

```solidity
function test_aHandleFromNowhereReadsAsZero() public {
    euint32 mine = _mint32(7);
    euint32 foreign = euint32.wrap(keccak256("a handle this stack never minted"));

    assertGt(getHCU(mine), 0, "this one is ours");
    assertEq(getHCU(foreign), 0, "and this one is not, which is what zero says");
}
```

```sh
forge test --match-path test/internal/GetHCU.t.sol --match-test '^test_aHandleFromNowhereReadsAsZero\('
```

## Lift the caps

The local stack applies the caps of the protocol. A long chain of dependent operations in one call hits the depth cap:

<!-- source: test/testFhevm/DisableHCUDepthLimit.t.sol#depthCapTrips -->

```solidity
function test_theLocalStackCapsDepth() public {
    vm.expectRevert(IHCULimit.HCUTransactionDepthLimitExceeded.selector);
    chain.run(TOO_DEEP);
}
```

A chain of dependent operations that is too deep reverts with `HCUTransactionDepthLimitExceeded()`. Here
`chain.run(TOO_DEEP)` makes 40 dependent additions in one call. `IHCULimit` declares the error: import it from
`@fhevm/forge/interfaces/IHCULimit.sol`.

To lift the depth cap only, call `disableHCUDepthLimit()`. The depth cap becomes equal to the transaction cap, and the
transaction and block caps still apply:

<!-- source: test/testFhevm/DisableHCUDepthLimit.t.sol#disableDepth -->

```solidity
function test_disableHCUDepthLimitLetsTheChainThrough() public {
    disableHCUDepthLimit();

    uint48 txCap = limit.getMaxHCUPerTx();
    assertEq(limit.getMaxHCUDepthPerTx(), txCap, "depth == tx cap: it cannot bind on its own any more");
    assertEq(txCap, 20_000_000, "tx cap untouched");
    assertTrue(chain.run(TOO_DEEP) != bytes32(0), "the depth cap no longer trips");
    vm.expectRevert();
    chain.run(TOO_DEEP * 3); // > 20M in one call: the transaction cap still meters
}
```

`limit` is the `HCULimit` contract of the stack, which holds the caps.

To lift the block, transaction and depth caps, call `disableHCULimits()`:

<!-- source: test/testFhevm/DisableHCUDepthLimit.t.sol#disableAll -->

```solidity
function test_disableHCULimitsLiftsEverything() public {
    disableHCULimits();

    assertEq(limit.getGlobalHCUCapPerBlock(), type(uint48).max);
    assertEq(limit.getMaxHCUPerTx(), type(uint48).max);
    assertEq(limit.getMaxHCUDepthPerTx(), type(uint48).max);
    assertTrue(chain.run(TOO_DEEP * 3) != bytes32(0), "> 20M in one call, no longer refused");
}
```

```sh
forge test --match-path test/testFhevm/DisableHCUDepthLimit.t.sol
```

Try `disableHCUDepthLimit()` first: it changes the least, and a test that measures HCU keeps the transaction cap. Use
`disableHCULimits()` when the setup of the test, not the code under test, hits the transaction cap.

## Learn more

- [HCU](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu), in the protocol docs: the caps and the
  cost of each operation.
- [Read values without permission](read-values-without-permission.md): read the result of the calls that you measure.
- [The HCU allowlist is off](../where-tests-run/fork-a-public-chain.md#the-hcu-allowlist-is-off): why every contract
  computes in your tests, and what that does not prove on the real chain.
