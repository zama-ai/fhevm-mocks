---
title: Handle values from before the fork
description: State the cleartext of a handle that the fork never computed with forkUnknown, take it back, and set a policy for every unknown handle.
---

# Handle values from before the fork

On a fork, the library knows the cleartext of each value that the fork computes. A value that the real chain
computed before the fork, as the balance of an existing holder, is a handle with no cleartext in the test. A read
of that handle reverts. State the cleartext of such a handle with `forkUnknown`, or set a fork unknown policy: a
rule that says what every unknown handle of one type reads as.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

The tests on this page fork Sepolia. They need an RPC URL: set `SEPOLIA_RPC_URL`, as in
[Fork a public chain](fork-a-public-chain.md). The names that the tests share:

- `sepolia` is the `FhevmChain` of `getFhevmChain("testnet", "sepolia")`, and `blockA` is a recent block of
  Sepolia.
- `forked` is true when the run has an RPC URL for Sepolia. `vm.skip(!forked)` skips the test otherwise.
- `FHE_TEST` is a contract deployed on Sepolia that stores one `euint32` handle per account. `SENDER` is an account
  that already had a value in `FHE_TEST` before the fork.

## State the value with `forkUnknown`

Call `forkUnknown(handle, value)` after the fork, before the first read of the handle. From then on, every read of
that handle returns `value`, and every value that the fork computes from the handle is known too:

<!-- source: test/fork/ForkCleartextReads.t.sol#fork-unknown -->

```solidity
function test_aForkComputesAndDecryptsWithNoReplay() public {
    vm.skip(!forked);

    // -- 1. an ordinary fork. The real chain runs the production executor, and does not after this.
    fhevm.createSelectFork(sepolia, blockA);
    assertTrue(LibCleartextProbe.isCleartext(sepolia.fhevmExecutor), "the forked stack is cleartext now");
    assertEq(LibFhevmProtocol.currentConfig().plaintexts, sepolia.fhevmExecutor, "and is its own plaintext source");

    // -- 2. the value this account already held cannot be known, so the test states it -------------
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);

    // -- 3. what a user's test looks like ----------------------------------------------------------
    (externalEuint32 input, bytes memory proof) = encryptUint32(5, address(FHE_TEST), SENDER);
    vm.prank(SENDER);
    FHE_TEST.addEuint32(input, proof, 5, true);

    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1005, "the stated base plus what was encrypted");
}
```

`LibCleartextProbe.isCleartext` and `LibFhevmProtocol.currentConfig()` show that the forked stack now holds the
cleartexts itself. The test states 1000 for the value of `SENDER`, adds 5, and decrypts 1005. Run the test:

```sh
forge test --match-path test/fork/ForkCleartextReads.t.sol --match-test '^test_aForkComputesAndDecryptsWithNoReplay\('
```

To find out whether the test knows a handle without a revert, call `hasPlaintext(handle)`. It returns false for a
handle that the fork never computed and that the test never stated, even when a policy answers the read of that handle.

> [!WARNING]
> `forkUnknown` states a fact for the test. State only a value that you can justify, as a balance read on a block
> explorer, a value decrypted off-chain, or the amount you sent to a new wallet. Never pick a value to make an
> assertion pass.

## Take the statement back with `resetForkUnknown`

`resetForkUnknown(handle)` removes the value that `forkUnknown` stated. The handle is unknown again, and a read
reverts:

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

After `resetForkUnknown`, with no policy, the handle is unknown again, and `decryptPublic` reverts. Run the test:

```sh
forge test --match-path test/fork/ForkResetUnknown.t.sol --match-test '^test_withNoPolicyTheHandleIsUnknownAgain\('
```

Call `resetForkUnknown` only on a value from before the fork. On a value that the fork computed, `resetForkUnknown`
removes a cleartext that the fork needs: the next read of the value reverts with `CleartextErrorUnrecordedResult`, and
no policy answers.

## Answer for every unknown handle with a policy

A policy tells the fork what an unknown handle of one type reads as. Each type starts with the policy that refuses:
a read of an unknown handle reverts with `CleartextErrorUnknownHandle`. The cheats that set a policy:

| Cheat | Unknown handles of | Read as |
| --- | --- | --- |
| `forkUnknownDefaultEbool(value)`, `forkUnknownDefaultEuint8(value)`, ..., `forkUnknownDefaultEaddress(value)` | the one type in the name | `value` |
| `forkUnknownDeterministic()` | every type | a value derived from the handle |
| `forkUnknownRefuseEbool()`, ..., `forkUnknownRefuseEaddress()` | the one type in the name | a revert |
| `forkUnknownRefuse()` | every type | a revert |

A value stated with `forkUnknown` comes first: the fork asks the policy only for a handle with no stated value. A
cheat that refuses clears the policy, not the stated values. In the test below, the statement wins while it
exists, and the default of `euint32` answers after `resetForkUnknown`:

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

Run the test:

```sh
forge test --match-path test/fork/ForkResetUnknown.t.sol --match-test '^test_theTypesDefaultTakesOverOnceTheStatementIsGone\('
```

## State the values again on each fork

Each fork has its own store of cleartexts. A value stated on one fork is unknown on another fork, and
`resetForkUnknown` on one fork leaves the other forks unchanged:

<!-- source: test/fork/ForkResetUnknown.t.sol#one-store-per-fork -->

```solidity
function test_aResetOnOneForkLeavesTheOtherAlone() public {
    vm.skip(!forked);
    // Two blocks the endpoint still serves: a block counted back by hand falls out of its window.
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
    // THE HALF THAT CATCHES A MISDIRECTED WRITE: B must have CHANGED. Asserting only that A is
    // untouched passes for a reset that did nothing at all, which is the failure this is here for.
    vm.expectRevert();
    this.decryptPublicExternally(onB);

    fhevm.selectFork(forkA);
    assertEq(decryptPublic(onA), 1000, "and A never heard about it");
}
```

Each fork keeps its own statements: a reset on one fork leaves the other fork alone. Run the test:

```sh
forge test --match-path test/fork/ForkResetUnknown.t.sol --match-test '^test_aResetOnOneForkLeavesTheOtherAlone\('
```

`fhevm.rollFork` gives the fork a new store too. After a roll, state the values again.

## Call the cheats only on a fork

On the in-memory stack, the library computed every value, so no handle is unknown. `forkUnknown`, `resetForkUnknown`,
and the policy cheats revert there with a `NOT A FORK` message:

<!-- source: test/testFhevm/ForkUnknown.t.sol#not-a-fork -->

```solidity
function test_RevertIf_ForkUnknownOnCleartextStack() public {
    euint32 value = euint32.wrap(bytes32(uint256(1)));
    vm.expectRevert(bytes(LibFhevmFail.notAFork(FHEVM_EXECUTOR_ADDRESS)));
    this.forkUnknownExternally(value);
}
```

`forkUnknown` works only on a fork: on the in-memory stack, the call reverts. To read a value on that stack, call
`plaintextOf` instead. Run the test:

```sh
forge test --match-path test/testFhevm/ForkUnknown.t.sol --match-test '^test_RevertIf_ForkUnknownOnCleartextStack\('
```

## Learn more

- [Unknown handles on a fork](../../concepts/unknown-handles-on-a-fork.md): in which order the fork answers a read.
- [Switch forks and snapshots](switch-forks-and-snapshots.md): several forks in one test, and `fhevm.rollFork`.
- [Read values without permission](../testing/read-values-without-permission.md): `plaintextOf`, `hasPlaintext`, and
  `tryPlaintextOf`.
- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles), in the protocol docs.
- The [API reference](../../../reference/).
