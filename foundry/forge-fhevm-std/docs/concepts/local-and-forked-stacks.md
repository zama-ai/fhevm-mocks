---
title: Local and forked stacks
description: One API on two stacks, the in-memory one and a forked chain, and why forks go through fhevm.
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

## Learn more

- [Fork a public chain](../guides/where-tests-run/fork-a-public-chain.md)
- [Switch forks and snapshots](../guides/where-tests-run/switch-forks-and-snapshots.md)
- [Fork anvil or a cleartext node](../guides/where-tests-run/fork-anvil-or-a-cleartext-node.md)
