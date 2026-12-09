---
title: Test on a chain without FHEVM
description: Fork a chain that the ZamaConfig of your @fhevm/solidity does not list, with cleartextChain or a registered stack, and see why a production contract reverts there.
---

# Test on a chain without FHEVM

This page covers a chain where the `ZamaConfig` of your `@fhevm/solidity` cannot give a contract its FHEVM stack:

- a chain that carries no FHEVM yet, as Arbitrum or Base, where you plan to deploy once FHEVM is there;
- a chain where Zama deployed an FHEVM stack that your `ZamaConfig` does not list.

The test can fork such a chain, but a production contract reverts on the fork. The page shows how to fork the chain,
and why the contract reverts. [Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md) shows how to deploy
the contract anyway.

## Fork the chain with `cleartextChain`

Give the chain an RPC URL the way forge-std does: declare its alias in the `[rpc_endpoints]` section of
`foundry.toml`, or set the environment variable `<ALIAS>_RPC_URL`, as `ARBITRUM_RPC_URL`.
[Set the RPC URL](fork-a-public-chain.md#set-the-rpc-url) gives the order in which the library looks for it. Then fork
the chain with `cleartextChain`:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#provision -->

```solidity
function test_theCleartextStackIsProvisionedOnFirstContact() public {
    vm.skip(!forked);
    FhevmChain memory arbitrum = cleartextChain("arbitrum");
    fhevm.createSelectFork(arbitrum);

    assertEq(block.chainid, 42161, "Arbitrum's chain id, untouched");
    assertGt(arbitrum.acl.code.length, 0, "the cleartext stack is deployed in the fork");
}
```

`cleartextChain("arbitrum")` describes the cleartext stack at its usual addresses, with the RPC URL of the `arbitrum`
alias. At the fork, the library finds no stack at those addresses, and deploys the stack into the fork. The fork keeps
the chain id of Arbitrum. `forked` is true when the run configures a URL for `arbitrum`. Set `ARBITRUM_RPC_URL` to the
URL of your Arbitrum endpoint, then run the test:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_theCleartextStackIsProvisionedOnFirstContact\('
```

`getFhevmChain("arbitrum")` reverts: `getFhevmChain` returns only chains that a group of the FHEVM protocol serves.
Arbitrum has no built-in RPC URL either, so the run must give one.

The Arbitrum node is not anvil: the stack exists in the fork only, and each new fork deploys the stack again.

> [!WARNING]
> Select the fork in `setUp`, or as the first statement of the test, before any SDK call and before any call to a
> contract that uses FHE, and compute on the fork every value that the test checks on the fork. When a test uses FHEVM
> before its first fork, the stack of the fork holds what the in-memory stack held, a decryption makes the fork fail,
> and a later fork of the chain fails with `ENTRY NAMES A CONTRACT THAT IS NOT THERE`.
> [Use FHEVM after the first fork](../../concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## Fork a chain whose stack `ZamaConfig` does not list

When Zama deploys an FHEVM stack on a new chain, a later version of `@fhevm/solidity` lists the chain in its
`ZamaConfig`. First update `@fhevm/solidity` to its latest version: if that version lists the chain, a production
contract finds the stack, and the rest of this page does not apply.

Suppose that the latest version does not list the chain yet: Zama deployed an FHEVM stack on a chain `foo`, with chain
id `0xdeadbeef`, not listed in the `ZamaConfig` of your `@fhevm/solidity`. Register `foo` with the addresses of its stack, from the
[contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses) page,
as in [Fork a chain that the table does not list](fork-a-public-chain.md#fork-a-chain-that-the-table-does-not-list),
and fork `foo`. The library uses the stack of `foo`, at the addresses that the test registered.

## See why a production contract reverts

A production contract inherits `ZamaEthereumConfig` from `@fhevm/solidity`. On the fork, its constructor reverts with
`ZamaProtocolUnsupported()`. Behind the scenes:

1. The fork keeps the chain id of the chain: 42161 on Arbitrum.
2. The library uses the stack of the fork: the cleartext stack that it deployed, or the stack registered for the chain.
   The test knows the stack.
3. The contract does not. The constructor of `ZamaEthereumConfig` looks up `block.chainid` in `ZamaConfig`, the list
   of chains that your `@fhevm/solidity` knows, and `ZamaConfig` has no entry for the chain. To see the chains that
   your `ZamaConfig` knows, read `getCoprocessorConfig` in `@fhevm/solidity/config/ZamaConfig.sol`.

On Arbitrum:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#defaultRefuses -->

```solidity
function test_default_theProductionConfigRefusesTheChain() public {
    vm.skip(!forked || debugBuild);
    fhevm.createSelectFork(cleartextChain("arbitrum"));

    vm.expectRevert(ProfileConfig.ZamaProtocolUnsupported.selector);
    this.deployCounterExternally();
}
```

`ProfileConfig` is the `ZamaConfig` library of the current build profile. `deployCounterExternally` is a helper of the
test that deploys `FHECounterPublicDecrypt`, an example counter, in an external call. `debugBuild` is true under the
`fhevm-debug` profile. Run the test under the default profile:

```sh
forge test --match-path test/fork/CleartextOnForeignChain.t.sol --match-test '^test_default_theProductionConfigRefusesTheChain\('
```

To deploy the contract anyway, give it its FHEVM stack: [Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md).

## Learn more

- [Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md): a test variant, a variant of `ZamaConfig.sol`,
  or the `fhevm-debug` profile.
- [Fork a public chain](fork-a-public-chain.md): fork a chain that carries the protocol, and the order in which the
  library finds an RPC URL.
- [Fork anvil or a cleartext node](fork-anvil-or-a-cleartext-node.md): the cleartext stack on a node.
- [Chains and RPC](../../reference/chains-and-rpc.md): the built-in chains, and `setFhevmChain`.
- The [API reference](../../../reference/) of `@fhevm/forge`.
