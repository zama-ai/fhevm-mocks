---
title: Local and forked stacks
description: One API on two stacks, the in-memory stack and a forked chain; what a fork prepares, why forks go through fhevm, and why a test uses FHEVM only after its first fork.
---

# Local and forked stacks

A test encrypts, calls, and decrypts with the same code on two kinds of stack: the stack that `@fhevm/forge` deploys in
memory, and a forked chain's stack. Most of the difference happens once, when the test forks.

## The in-memory stack

`TestFhevm`'s constructor deploys the cleartext stack in the test EVM before `setUp` runs. The stack knows every
value's cleartext, because it computed every value. This is the default, and the fastest stack.

## A forked stack

`fhevm.createSelectFork` forks a chain, such as Sepolia, and prepares the fork's FHEVM contracts before the test uses
them:

1. **The version.** A stack one protocol generation behind is upgraded in the fork. Any other version is refused.
2. **The signers.** The fork's verifiers expect signatures from signers whose keys nobody here holds. The library
   registers its own signers, so the fork accepts the proofs that the test builds.
3. **The cleartext implementation.** The fork's FHEVM contracts get the cleartext stack's code. Their storage stays,
   so the chain's permissions and handles are the real ones.

From then on, the fork computes and decrypts like the in-memory stack, with one difference: the cleartext of a value
that the chain computed before the fork is unknown, and the test states it.
[Unknown handles on a fork](unknown-handles-on-a-fork.md) explains how the fork answers for such a value.

## Fork through `fhevm`, not through `vm`

The library prepares each fork once and tracks which fork is active. `vm.createSelectFork` and `vm.selectFork` switch
the chain without the library, so the next SDK call reverts with `FORK DRIFT`. Fork, select, roll, and take snapshots
through `fhevm`, and use `vm` for everything else.

`fhevm` is a contract, so each `fhevm.` function is a call, and a pending `vm.prank` applies to it. Arm `vm.prank`
after the `fhevm.` calls, right before the call that the prank is for.
[SDK functions and cheatcodes](sdk-functions-and-cheatcodes.md) explains the same rule for the SDK functions.

## No way back from a fork

Forge cannot deselect a fork: once a test selects one, the in-memory stack is gone for the rest of the test. To test
both stacks, write two test contracts, or fork a local anvil node instead of using the in-memory stack.

## Use FHEVM after the first fork

On a chain without FHEVM, such as Arbitrum, and on an anvil node, the library deploys its cleartext stack into the fork
at the in-memory stack's addresses. Forge starts each fork with the accounts that the test used in memory before its
first fork. A test that uses FHEVM before its first fork therefore gets a fork whose stack is not clean. A use of FHEVM
is an SDK call, such as `encryptUint64`, `decryptPublic`, or `hasPlaintext`, or a call to a contract that uses FHE.

**A use of FHEVM before the first fork of a test is not supported, and its results are undefined.** What goes wrong
depends on the use, on the chain, and, on an anvil node, on what the node already holds. The known cases follow, and
others may exist:

- After an FHE operation, such as a sum, or a read, such as `plaintextOf` or `hasPlaintext`, a fork of a chain without
  FHEVM holds the in-memory stack's values, even after `fhevm.rollFork`. `hasPlaintext` then returns true for a handle
  that the fork never computed.
- After a decryption with `decryptPublic` or `decrypt`, the first fork of a chain without FHEVM fails:
  `fhevm.createSelectFork` reverts with `NonIncreasingKmsContextId`.
- After an FHE operation, an encryption, or a read, a later fork of a chain without FHEVM fails with
  `ENTRY NAMES A CONTRACT THAT IS NOT THERE`.
- After an FHE operation, a fork of an anvil node that already holds the library's stack, from an earlier run or from
  another test contract of the same run, fails with `ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT`. The node's
  stack and the in-memory stack share their addresses, but not the contracts behind them.

This version of the library cannot remove what Forge carries into the fork. A fork of a chain that runs FHEVM, such as
Sepolia, is not affected, because that chain's FHEVM contracts are at other addresses.

[Fork before any use of FHEVM](../guides/forking/test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) shows
what to do and what to avoid.

## Learn more

- [Fork a public chain](../guides/forking/fork-a-public-chain.md)
- [Test on a chain without FHEVM](../guides/forking/test-on-a-chain-without-fhevm.md)
- [Switch forks and snapshots](../guides/forking/switch-forks-and-snapshots.md)
- [Handle values from before the fork](../guides/forking/handle-values-from-before-the-fork.md)
