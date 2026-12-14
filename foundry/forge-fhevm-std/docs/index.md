---
title: Overview
description: The standard library to test FHEVM confidential contracts with Foundry.
---

# @fhevm/forge

`@fhevm/forge` is the standard library to test FHEVM confidential contracts with [Foundry](https://getfoundry.sh). You
encrypt inputs, call your contract, and decrypt results in a plain `forge test`, as you would test any other contract.

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // 1. encrypt
vm.prank(alice);
counter.increment(v, proof); // 2. call
assertEq(decryptPublic(counter.getCount()), 5); // 3. decrypt
```

## How it works

On a real network, FHE computations run on off-chain coprocessors and decryptions go through the KMS. `@fhevm/forge`
replaces them with a [cleartext FHEVM stack](concepts/cleartext-stack.md) deployed inside the test EVM.

- **No node, no mocks.** `forge test` is all you run.
- **Your contract doesn't change.** It keeps its `ZamaConfig` configuration, which also answers on the local chain
  `31337`.
- **Same rules as the protocol.** Input proofs and ACL permissions are checked as on a real network.
- **Forks work too.** A test can fork a chain that runs FHEVM, such as Sepolia, with `fhevm.createSelectFork(...)`.

Your test inherits `TestFhevm` instead of forge-std's `Test`. `TestFhevm` extends `Test`, so `vm`, `assertEq` and
`makeAddr` still work.

> [!NOTE]
> A passing test proves your contract's logic and permissions. It doesn't measure the cost of real FHE work, or prove that the real KMS answers.

## Supported API

The supported API is what the [API reference](../reference/) lists.

> [!CAUTION]
> Don't import from the `_host/` or `_private/` folders of `@fhevm/forge`: they are internal and can change or disappear
> in any version.

Need a function that only an internal file has? [Open an issue](https://github.com/zama-ai/fhevm-mocks/issues) to ask
for it to be made public.

## Where to go next

- [Installation](installation.md): add `@fhevm/forge` to a Foundry project.
- [Quickstart](quickstart.md): a first encrypted test, in five minutes.
- [Tutorial](tutorial/index.md): build and test an encrypted counter, step by step.
- [Guides](guides/): encrypt inputs, decrypt values, fork a chain, run in CI.
- [Concepts](concepts/): how the cleartext stack works, and what it doesn't prove.
- [API reference](../reference/): every function, with tested examples.
- [Troubleshooting](troubleshooting.md): fixes for common errors.
- [Changelog](changelog.md): breaking changes per version, and how to update your tests.
