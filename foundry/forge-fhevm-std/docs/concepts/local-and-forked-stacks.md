---
title: Local and forked stacks
description: One API on two stacks, the in-memory one and a forked chain, why forks go through fhevm, and why a test uses FHEVM after its first fork.
---

# Local and forked stacks

A test encrypts, calls, and decrypts with the same code on two kinds of stack: the stack that `@fhevm/forge` deploys in
memory, and the stack of a forked chain. Most of what differs happens once, when the test forks.

## The in-memory stack

The constructor of `TestFhevm` deploys the cleartext stack in the test EVM before `setUp` runs. The stack knows the
cleartext of every value, because the stack computed every value. This is the default, and the fastest stack.

## A forked stack

`fhevm.createSelectFork` forks a chain, as Sepolia, and prepares the FHEVM contracts of the fork before the test uses
them:

1. **The version.** A stack one protocol generation behind is upgraded in the fork; any other version is refused.
2. **The signers.** The verifiers of the fork expect signatures from signers whose keys nobody here holds. The library
   registers its own signers, so the proofs that the test builds are accepted.
3. **The cleartext implementation.** The FHEVM contracts of the fork get the code of the cleartext stack. Their storage
   stays: the permissions and the handles of the chain are the real ones.

From then on, the fork computes and decrypts as the in-memory stack does, with one difference: the cleartext of a
value that the chain computed before the fork is unknown. The test states that value.
[Unknown handles on a fork](unknown-handles-on-a-fork.md) explains how the fork answers for such a value, and
[Handle values from before the fork](../guides/where-tests-run/handle-values-from-before-the-fork.md) shows how.

## Fork through `fhevm`, not through `vm`

The library prepares each fork once, and tracks which fork is active. `vm.createSelectFork` and `vm.selectFork` switch
the chain without the library, so the next SDK call reverts with `FORK DRIFT`. Fork, select, roll, and take snapshots
through `fhevm`; use `vm` for everything else.

`fhevm` is a contract, so each `fhevm.` function is a call. A pending `vm.prank` applies to that call: arm `vm.prank`
after the `fhevm.` calls, right before the call that the prank is for.
[SDK functions and cheatcodes](sdk-functions-and-cheatcodes.md) explains the same rule for the SDK functions.

## No way back from a fork

Forge has no way to deselect a fork: once a test selects a fork, the in-memory stack is gone for the rest of the test.
To test both stacks, write two test contracts, or fork a local anvil node instead of using the in-memory stack.

## Use FHEVM after the first fork

A chain without FHEVM, as Arbitrum, and an anvil node get the cleartext stack of the library: the library deploys the
stack into the fork at the same addresses as the in-memory stack. Forge starts each fork with the accounts that the
test used in memory before its first fork. A use of FHEVM is a call to an SDK function, as `encryptUint64`,
`decryptPublic` or `hasPlaintext`, or a call to a contract that uses FHE.

**A use of FHEVM before the first fork of a test is not supported, and its results are undefined.** The stack of the
fork is not clean, and what goes wrong depends on the use, on the chain and, on an anvil node, on what the node already
holds. The cases below are the ones known today; others may exist:

- after an FHE operation, as a sum, or a read, as `plaintextOf` or `hasPlaintext`: a fork of a chain without FHEVM
  holds the values of the in-memory stack, also after `fhevm.rollFork`, so `hasPlaintext` returns true for a handle
  that the fork never computed;
- after a decryption, `decryptPublic` or `decrypt`: the first fork of a chain without FHEVM fails, and
  `fhevm.createSelectFork` reverts with `NonIncreasingKmsContextId`;
- after an FHE operation, an encryption or a read: a later fork of a chain without FHEVM fails with
  `ENTRY NAMES A CONTRACT THAT IS NOT THERE`;
- after an FHE operation: a fork of an anvil node that already holds the stack of the library, from an earlier run or
  from another test contract of the same run, fails with `ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`. The
  stack on the node and the in-memory stack share their addresses, but not the contracts behind them.

This version of the library cannot remove what Forge carries into the fork. A fork of a chain that runs FHEVM, as
Sepolia, is not affected: the FHEVM contracts of that chain are at other addresses.

The examples below fork Arbitrum. `arbitrum` is the chain that `cleartextChain("arbitrum")` returns, with an RPC URL,
and `blockNumber` is a block of Arbitrum. `SumDapp` is a contract that adds 3 and 4 and stores the sum.

❌ Not OK:

<!-- source: test/fork/InMemoryUseBeforeTheFirstFork.t.sol#notOk -->

```solidity
SumDapp inMemory = new SumDapp(fhevm.protocol());
inMemory.computeSum(); // the in-memory stack records the sum
euint64 sum = inMemory.sum();

fhevm.createSelectFork(arbitrum, blockNumber);

assertTrue(hasPlaintext(sum)); // the stack of the fork holds the record of the in-memory stack
```

The fork starts with what the test used in memory. Here the test computes the sum before the fork, so the stack of the
fork knows a sum that the fork never computed.

✅ OK:

<!-- source: test/fork/InMemoryUseBeforeTheFirstFork.t.sol#ok -->

```solidity
fhevm.createSelectFork(arbitrum, blockNumber); // fork before any use of FHEVM in the test

SumDapp onFork = new SumDapp(fhevm.protocol());
onFork.computeSum();

assertEq(plaintextOf(onFork.sum()), 7);
```

Select the first fork before any use of FHEVM in the test. Here the test forks first, so the stack of the fork starts
empty, and the sum is the one that the fork computed.

On an anvil node that already holds the stack, the same use breaks the fork itself. `anvil` is the chain that
`getFhevmChain("local", "anvil")` returns.

❌ Not OK:

<!-- source: test/anvilReusedNode/InMemoryUseBeforeTheForkOfAReusedNode.t.sol#avoid -->

```solidity
SumDapp inMemory = new SumDapp(fhevm.protocol());
inMemory.computeSum(); // a use of FHEVM before the first fork

try fhevm.createSelectFork(anvil) {
    fail("the fork of a node holding the stack worked after a use in memory");
} catch (bytes memory reason) {
    // ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT
    assertTrue(vm.indexOf(string(reason), NOT_A_HOST_CONTRACT) != type(uint256).max, string(reason));
}
```

The test computes a sum in memory, then forks the node: `fhevm.createSelectFork(anvil)` reverts with
`ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`.

✅ OK:

<!-- source: test/anvilReusedNode/InMemoryUseBeforeTheForkOfAReusedNode.t.sol#do -->

```solidity
fhevm.createSelectFork(anvil); // fork before any use of FHEVM in the test

SumDapp onFork = new SumDapp(fhevm.protocol());
onFork.computeSum();

assertEq(plaintextOf(onFork.sum()), 7);
```

The test forks the same node first, and the stack of the node works.

### What to do, and what to avoid

Do:

- Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call to a
  contract that uses FHE.
- Compute on the fork every value that the test checks on the fork.
- Put the tests of the in-memory stack and the tests of a fork in two test contracts.

Avoid:

- An SDK call before the first fork of the test: an encryption, a decryption, `plaintextOf` or `hasPlaintext`.
- A call to a contract that uses FHE before the first fork of the test.
- A handle computed in memory and used on a fork of a chain without FHEVM: the fork reverts with
  `CleartextErrorHandleChainIdMismatch`, because the handle carries the chain id of the in-memory chain.

Work that `setUp` does in memory before the test starts is not carried, as long as the test itself uses no FHEVM
before its first fork.

## Learn more

- [Fork a public chain](../guides/where-tests-run/fork-a-public-chain.md)
- [Switch forks and snapshots](../guides/where-tests-run/switch-forks-and-snapshots.md)
- [Fork anvil or a cleartext node](../guides/where-tests-run/fork-anvil-or-a-cleartext-node.md)
