---
title: Handle values from before the fork
description: State the cleartext of a handle that the fork never computed with forkUnknown, take it back, set a policy for every unknown handle, and pick the right cheat.
---

# Handle values from before the fork

On a fork, the library knows the cleartext of each value that the fork computes. A value that the real chain computed
before the fork, such as an existing holder's balance, is a handle with no cleartext in the test, and a read of it
reverts. State its cleartext with `forkUnknown`, or set a fork unknown policy: a rule that says what every unknown
handle of one type reads as.

> [!WARNING]
> SDK functions are internal, so `vm.expectRevert` and `vm.prank` cannot target one: `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) shows how to write the test.

The tests on this page fork Sepolia, so set `SEPOLIA_RPC_URL` as in [Fork a public chain](fork-a-public-chain.md).
They share these names:

- `sepolia` is the `FhevmChain` of `getFhevmChain("testnet", "sepolia")`, and `blockA` is a recent Sepolia block.
- `forked` is true when the run has a Sepolia RPC URL. `vm.skip(!forked)` skips the test otherwise.
- `FHE_TEST` is a contract deployed on Sepolia that stores one `euint32` handle per account. `SENDER` is an account
  that had a value in it before the fork.

## Pick a cheat

| The test needs | Use |
| --- | --- |
| The real value of a few handles, such as a balance read on a block explorer or an amount sent to a new wallet | `forkUnknown(value, clear)` |
| One value for every unknown handle of a type | `forkUnknownDefaultEuint32(value)` and the others |
| A value for every unknown handle, whatever it is | `forkUnknownDeterministic()` |
| A revert on every handle that the test forgot to state | nothing: each fork starts that way. After a policy, `forkUnknownRefuse()` |

> [!WARNING]
> A stated value or a policy is an assumption: a passing test proves the contract's logic for that value, not for the
> real one. State only a value that you can justify, never one picked to make an assertion pass.

## State the value with `forkUnknown`

Call `forkUnknown(handle, value)` after the fork, before the first read of the handle. From then on, every read of the
handle returns `value`, and every value that the fork computes from it is known too:

<!-- source: test/fork/ForkCleartextReads.t.sol#fork-unknown -->

```solidity
function test_aForkComputesAndDecryptsWithNoReplay() public {
    vm.skip(!forked);

    fhevm.createSelectFork(sepolia, blockA);
    assertTrue(LibCleartextProbe.isCleartext(sepolia.fhevmExecutor), "the forked stack is cleartext now");
    assertEq(LibFhevmProtocol.currentConfig().plaintexts, sepolia.fhevmExecutor, "and is its own plaintext source");

    // Stored before the fork, so the test states it.
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);

    (externalEuint32 input, bytes memory proof) = encryptUint32(5, address(FHE_TEST), SENDER);
    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 5, true);

    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1005, "the stated base plus what was encrypted");
}
```

To check without a revert whether the test knows a handle, call `hasPlaintext(handle)`. It returns false for a handle
that the fork never computed and the test never stated, even when a policy answers reads of it.

## Take the statement back with `resetForkUnknown`

`resetForkUnknown(handle)` removes the value that `forkUnknown` stated. With no policy, the handle is unknown again and
a read reverts:

<!-- source: test/fork/ForkResetUnknown.t.sol#reset-fork-unknown -->

```solidity
function test_withNoPolicyTheHandleIsUnknownAgain() public {
    vm.skip(!forked);
    fhevm.createSelectFork(sepolia, blockA);

    euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

    forkUnknown(inherited, 1000);
    assertEq(decryptPublic(inherited), 1000, "stated");

    resetForkUnknown(inherited);
    vm.expectRevert();
    this.decryptPublicExternally(inherited);
}
```

> [!WARNING]
> Call `resetForkUnknown` only on a value from before the fork. On a value that the fork computed, the next read reverts
> with `CleartextErrorUnrecordedResult`, and no policy answers.

## Answer for every unknown handle with a policy

A policy tells the fork what an unknown handle of one type reads as. Each type starts with the refusing policy: a read
of an unknown handle reverts with `CleartextErrorUnknownHandle`.

| Cheat | Unknown handles of | Read as |
| --- | --- | --- |
| `forkUnknownDefaultEbool(value)`, `forkUnknownDefaultEuint8(value)`, ..., `forkUnknownDefaultEaddress(value)` | the one type in the name | `value` |
| `forkUnknownDeterministic()` | every type | a value derived from the handle |
| `forkUnknownRefuseEbool()`, ..., `forkUnknownRefuseEaddress()` | the one type in the name | a revert |
| `forkUnknownRefuse()` | every type | a revert |

A value stated with `forkUnknown` comes first: the fork asks the policy only for a handle with no stated value. A
refusing cheat clears the policy, not the stated values. Below, the statement wins while it exists, and the `euint32`
default answers after `resetForkUnknown`:

<!-- source: test/fork/ForkResetUnknown.t.sol#type-default -->

```solidity
function test_theTypesDefaultTakesOverOnceTheStatementIsGone() public {
    vm.skip(!forked);
    fhevm.createSelectFork(sepolia, blockA);

    euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

    forkUnknownDefaultEuint32(777);
    forkUnknown(inherited, 1000);
    assertEq(decryptPublic(inherited), 1000, "the statement wins while it stands");

    resetForkUnknown(inherited);
    assertEq(decryptPublic(inherited), 777, "and the type answers once it does not");
}
```

## State the values again on each fork

Each fork has its own cleartext store. A value stated on one fork is unknown on another, and `resetForkUnknown` on one
fork leaves the others unchanged:

<!-- source: test/fork/ForkResetUnknown.t.sol#one-store-per-fork -->

```solidity
function test_aResetOnOneForkLeavesTheOtherAlone() public {
    vm.skip(!forked);
    // A block counted back by hand can fall out of the endpoint's window: ask for two it still serves.
    (uint256 newer, uint256 older) = ForkBlocks.recentPair(sepolia.rpcUrl);

    uint256 forkA = fhevm.createSelectFork(sepolia, newer);
    euint32 onA = FHE_TEST.getEuint32Of(SENDER);
    forkUnknown(onA, 1000);
    assertEq(decryptPublic(onA), 1000, "stated on A");

    uint256 forkB = fhevm.createSelectFork(sepolia, older);
    assertTrue(forkB != forkA, "two forks, not one");

    euint32 onB = FHE_TEST.getEuint32Of(SENDER);
    forkUnknown(onB, 2000);
    assertEq(decryptPublic(onB), 2000, "stated on B");

    resetForkUnknown(onB);
    // Check that B changed: checking only that A is untouched also passes for a reset that did nothing.
    vm.expectRevert();
    this.decryptPublicExternally(onB);

    fhevm.selectFork(forkA);
    assertEq(decryptPublic(onA), 1000, "and A never heard about it");
}
```

`fhevm.rollFork` gives the fork a new store too, so state the values again after a roll.

## Call the cheats only on a fork

The in-memory stack computed every value, so no handle is unknown there. `forkUnknown`, `resetForkUnknown`, and the
policy cheats revert with `NOT A FORK`. To read a value on that stack, call `plaintextOf`.

<!-- source: test/testFhevm/ForkUnknown.t.sol#not-a-fork -->

```solidity
function test_RevertIf_ForkUnknownOnCleartextStack() public {
    euint32 value = euint32.wrap(bytes32(uint256(1)));
    vm.expectRevert(bytes(LibFhevmFail.notAFork(FHEVM_EXECUTOR_ADDRESS)));
    this.forkUnknownExternally(value);
}
```

## Learn more

- [Unknown handles on a fork](../../concepts/unknown-handles-on-a-fork.md)
- [Switch forks and snapshots](switch-forks-and-snapshots.md)
- [Read values without permission](../testing/read-values-without-permission.md)
- [API reference](../../../reference/)
