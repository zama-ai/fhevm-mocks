---
title: Overview
description: Test FHEVM contracts with a plain forge test, using @fhevm/forge.
---

# @fhevm/forge

`@fhevm/forge` is the FHEVM standard library for [Foundry](https://getfoundry.sh). With `@fhevm/forge`, a plain
`forge test` encrypts the inputs of a confidential contract, calls the contract, and decrypts the result. You don't
start a node and you don't write mocks.

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // 1. encrypt
vm.prank(alice);
counter.increment(v, proof); // 2. call
assertEq(decryptPublic(counter.getCount()), 5); // 3. decrypt
```

## How it works

On a real network, the FHE computation runs off-chain on coprocessors, and a decryption goes through the KMS. A unit
test can't reach either. So `@fhevm/forge` deploys a **cleartext FHEVM stack** into the test EVM instead: the ACL, the
FHE executor, the input and KMS verifiers, and the KMS. The stack runs the same permission checks as the protocol, but
keeps each value in cleartext, so a test can check what an encrypted computation produced.

- Your contract doesn't change. The contract inherits the configuration of `@fhevm/solidity/config/ZamaConfig.sol`
  for the chains that the contract targets: `ZamaEthereumConfig` for Ethereum and Sepolia, `ZamaPolygonConfig` for
  Polygon and Amoy, `ZamaBscConfig` for the BNB Chain testnet (in recent versions of `@fhevm/solidity`), or
  `ZamaMultiChainConfig` for every supported chain. Each configuration also answers on the local chain `31337`, where
  the tests run.
- Your test inherits `TestFhevm` instead of the `Test` of forge-std. `TestFhevm` extends `Test`, so `vm`, `assertEq`,
  `makeAddr` and the rest still work.
- The constructor of `TestFhevm` deploys the cleartext stack before `setUp` runs, at the addresses that every
  configuration of `ZamaConfig.sol` returns on chain `31337`.
- By default, a test runs on that local stack. A test can also fork a chain that runs FHEVM, as Sepolia, with
  `fhevm.createSelectFork(...)`.

A passing test proves that the logic and the permissions of your contract are right. A passing test doesn't measure
the cost of real FHE work, and doesn't prove that the real KMS answers.

## What the package supports

The supported API of `@fhevm/forge` is the set of functions, types, errors and constants that the
[API reference](../reference/) lists. A test imports them from the files at the root of the package, as
`@fhevm/forge/TestFhevm.sol`.

> [!CAUTION]
> The folders `_host/` and `_private/` of `@fhevm/forge` hold the internal code of the package, and that code is not
> supported. An import from either folder, as `@fhevm/forge/_private/FhevmVm.sol`, and a call to a function that
> either folder declares, are outside the supported API. An internal file can change, move, or be removed in any
> version, with no notice and no migration path. A test that depends on an internal file can stop compiling, or can
> change behaviour, when the package is updated.

When a test needs a function that only an internal file declares, open an issue on
[zama-ai/fhevm-mocks](https://github.com/zama-ai/fhevm-mocks/issues) and describe the need, so that the function can
join the supported API.

## Where to go next

- [Installation](installation.md): add `@fhevm/forge` to a Foundry project.
- [Quickstart](quickstart.md): your first encrypted test, in five minutes.
- [Tutorial](tutorial/index.md): build and test an encrypted counter, one step per page.
- [Guides](guides/testing/encrypt-inputs.md): one page for each task, as encrypting inputs or forking a chain.
- [Concepts](concepts/cleartext-stack.md): what the cleartext stack replaces, and what stays the same.
- [API reference](../reference/): every function of `TestFhevm`, with tested examples.
- [Troubleshooting](troubleshooting.md): a symptom, the cause, and the fix.
- [Changelog](changelog.md): the changes of each version that break a test, and the line to change.
