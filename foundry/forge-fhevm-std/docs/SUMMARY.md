# Summary

## Introduction

- [Overview](index.md)
- [Installation](installation.md)
- [Documentation for agents](agents.md)
- [Quickstart](quickstart.md)

## Tutorial

- [Introduction](tutorial/index.md)
- [First contract](tutorial/first-contract.md)
- [First test](tutorial/first-test.md)
- [Public decryption](tutorial/public-decryption.md)
- [Reading an error](tutorial/reading-an-error.md)

## Guides

- Testing: encrypt inputs, decrypt results, and assert reverts and HCU costs.
  - [Write a test contract with TestFhevm](guides/testing/test-fhevm.md): set up a test contract and see what it gets without imports.
  - [Encrypt inputs](guides/testing/encrypt-inputs.md): send encrypted values to a contract call.
  - [Decrypt as a user](guides/testing/decrypt-as-a-user.md): read a value that a contract allowed an account to read.
  - [Decrypt a public value](guides/testing/decrypt-publicly.md): read a publicly decryptable value, with or without the KMS proof.
  - [Test permissions and reverts](guides/testing/test-permissions-and-reverts.md): assert input and ACL errors with `vm.expectRevert`.
  - [Read values without permission](guides/testing/read-values-without-permission.md): check a result whatever the ACL says.
  - [Measure HCU](guides/testing/measure-hcu.md): read the HCU cost of a call, and lift the HCU caps.
- Forking: run your tests on a fork of a chain, such as Sepolia.
  - [Fork a public chain](guides/forking/fork-a-public-chain.md): test against the FHEVM protocol deployed on Sepolia or Ethereum mainnet.
  - [Fork anvil or a cleartext node](guides/forking/fork-anvil-or-a-cleartext-node.md): test on a local anvil node or a remote node that
    keeps the cleartext stack between runs.
  - [Test on a chain without FHEVM](guides/forking/test-on-a-chain-without-fhevm.md): fork a chain that your `ZamaConfig` does not list,
    such as Arbitrum.
  - [Give a contract its FHEVM stack](guides/forking/give-a-contract-its-fhevm-stack.md): deploy a production contract on such a chain
    when its constructor reverts with `ZamaProtocolUnsupported()`.
  - [Switch forks and snapshots](guides/forking/switch-forks-and-snapshots.md): use several forks in one test, roll a fork, or revert
    to a snapshot.
  - [Handle values from before the fork](guides/forking/handle-values-from-before-the-fork.md): read or compute on a value that the
    chain stored before the fork.
- [Run in CI](guides/run-in-ci.md): run in-memory tests on every push and fork tests in a job of their own.

## Concepts

- [Cleartext stack](concepts/cleartext-stack.md): what does a passing test prove, and what does it not?
- [Local and forked stacks](concepts/local-and-forked-stacks.md): how does one test API run in memory and on a fork?
- [Unknown handles on a fork](concepts/unknown-handles-on-a-fork.md): why does a fork hold handles with no cleartext?
- [Handles, inputs and the ACL](concepts/handles-inputs-and-the-acl.md): what does a test see of handles, inputs and permissions?
- [SDK functions and cheatcodes](concepts/sdk-functions-and-cheatcodes.md): why can't `vm.expectRevert` or `vm.prank` target an
  SDK function?

## Reference

- [API](../reference/)
- [Compatibility](reference/compatibility.md)
- [Chains and RPC](reference/chains-and-rpc.md)
- [Cleartext constants](reference/cleartext-constants.md)
- [Errors of @fhevm/forge](reference/errors.md)
- [Errors of the host contracts](reference/host-contract-errors.md)
- [Flags](reference/flags.md)

## Troubleshooting

- [Troubleshooting](troubleshooting.md)

## Migration

- [Changelog](changelog.md)
