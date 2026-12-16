---
title: Test on a chain without FHEVM
description: Fork a chain that your @fhevm/solidity's ZamaConfig does not list, with cleartextChain or a registered stack, fork it before any use of FHEVM, and see why a production contract reverts there.
---

# Test on a chain without FHEVM

This page covers a chain where your `@fhevm/solidity`'s `ZamaConfig` cannot give a contract its FHEVM stack:

- A chain with no FHEVM yet, such as Arbitrum or Base, where you plan to deploy once FHEVM is there.
- A chain where Zama deployed an FHEVM stack that your `ZamaConfig` does not list.

The test can fork such a chain, but a production contract reverts on the fork. To deploy the contract anyway, see
[Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md).

## Fork the chain with `cleartextChain`

Give the chain an RPC URL the forge-std way: declare its alias in the `[rpc_endpoints]` section of `foundry.toml`, or
set `<ALIAS>_RPC_URL`, such as `ARBITRUM_RPC_URL`. [Set the RPC URL](fork-a-public-chain.md#set-the-rpc-url) gives the
lookup order. Then fork the chain with `cleartextChain`:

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

`cleartextChain("arbitrum")` describes the cleartext stack at its usual addresses, with the `arbitrum` alias's RPC URL.
The library finds no stack there and deploys one into the fork. `forked` is true when the run configures a URL for
`arbitrum`.

`getFhevmChain("arbitrum")` reverts, because it returns only chains that an FHEVM group serves. Arbitrum has no
built-in RPC URL either, so the run must give one.

The Arbitrum node is not anvil, so the stack exists in the fork only, and each new fork deploys it again.

## Fork before any use of FHEVM

Forge starts the fork with what the test used in memory, so a use of FHEVM before the first fork leaves the fork's
stack unclean, with undefined results. [Use FHEVM after the first fork](../../concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork)
explains why and lists the known failures.

In the examples, `arbitrum` is `cleartextChain("arbitrum")` with an RPC URL, `blockNumber` is an Arbitrum block, and
`SumDapp` is a contract that adds 3 and 4 and stores the sum.

{% tabs %}
{% tab title="Do" %}
```solidity
fhevm.createSelectFork(arbitrum, blockNumber); // before any use of FHEVM in the test

SumDapp onFork = new SumDapp(fhevm.protocol());
onFork.computeSum();

assertEq(plaintextOf(onFork.sum()), 7);
```
{% endtab %}
{% tab title="Avoid" %}
```solidity
SumDapp inMemory = new SumDapp(fhevm.protocol());
inMemory.computeSum();
euint64 sum = inMemory.sum();

fhevm.createSelectFork(arbitrum, blockNumber);

assertTrue(hasPlaintext(sum)); // the fork's stack holds the in-memory stack's record
```
{% endtab %}
{% endtabs %}

In the second variant, the fork knows a sum that it never computed.

Do:

- Select the fork in `setUp`, or as the test's first statement, before any SDK call and any call to a contract that
  uses FHE. Work that `setUp` does in memory is not carried, as long as the test itself uses no FHEVM before its first
  fork.
- Compute on the fork every value that the test checks on the fork.
- Put the in-memory tests and the fork tests in separate test contracts.

Avoid:

- An SDK call before the test's first fork: an encryption, a decryption, `plaintextOf`, or `hasPlaintext`.
- A call to a contract that uses FHE before the test's first fork.
- A handle computed in memory and used on a fork of a chain without FHEVM. The fork reverts with
  `CleartextErrorHandleChainIdMismatch`, because the handle carries the in-memory chain's id.

## Fork a chain whose stack `ZamaConfig` does not list

When Zama deploys FHEVM on a new chain, a later `@fhevm/solidity` version lists the chain in its `ZamaConfig`. First
update `@fhevm/solidity` to its latest version. If that version lists the chain, a production contract finds the stack,
and the rest of this page does not apply.

Otherwise, register the chain with its stack's addresses from the [contract addresses](https://docs.zama.org/protocol/solidity-guides/smart-contract/configure/contract_addresses)
page, as in [Fork a chain that the table does not list](fork-a-public-chain.md#fork-a-chain-that-the-table-does-not-list),
and fork it. The library uses the stack at the addresses that the test registered.

## See why a production contract reverts

A production contract inherits `ZamaEthereumConfig` from `@fhevm/solidity`. On the fork, its constructor reverts with
`ZamaProtocolUnsupported()`:

1. The fork keeps the chain's id: 42161 on Arbitrum.
2. The library uses the fork's stack: the cleartext stack that it deployed, or the stack registered for the chain. The
   test knows the stack.
3. The contract does not. `ZamaEthereumConfig`'s constructor looks up `block.chainid` in `ZamaConfig`, the list of
   chains that your `@fhevm/solidity` knows, and finds no entry. To see the listed chains, read `getCoprocessorConfig`
   in `@fhevm/solidity/config/ZamaConfig.sol`.

On Arbitrum, under the default profile:

<!-- source: test/fork/CleartextOnForeignChain.t.sol#defaultRefuses -->

```solidity
function test_default_theProductionConfigRefusesTheChain() public {
    vm.skip(!forked || debugBuild);
    fhevm.createSelectFork(cleartextChain("arbitrum"));

    vm.expectRevert(ProfileConfig.ZamaProtocolUnsupported.selector);
    this.deployCounterExternally();
}
```

`ProfileConfig` is the current build profile's `ZamaConfig` library. `deployCounterExternally` deploys the example
counter `FHECounterPublicDecrypt` in an external call. `debugBuild` is true under the `fhevm-debug` profile.

## Learn more

- [Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md)
- [Fork anvil or a cleartext node](fork-anvil-or-a-cleartext-node.md)
- [Local and forked stacks](../../concepts/local-and-forked-stacks.md)
- [Chains and RPC](../../reference/chains-and-rpc.md)
