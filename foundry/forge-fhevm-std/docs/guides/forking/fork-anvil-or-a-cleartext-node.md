---
title: Fork anvil or a cleartext node
description: Fork a local anvil node or a remote node that runs the cleartext stack, and choose whether the library writes the stack onto the node.
---

# Fork anvil or a cleartext node

A fresh anvil node has no FHEVM protocol. When a test forks the node, the library deploys the cleartext stack into the
fork and writes it onto the node, so the stack stays after the test. A remote node that already holds the cleartext
stack at the usual addresses works the same way.

## Start anvil

In a separate terminal, start a node:

```sh
anvil
```

The node answers at `http://127.0.0.1:8545`, the `anvil` alias's built-in URL.

## Fork the node

Name the node in `setUp`:

<!-- source: test/anvil/AnvilFork.t.sol#anvilSetUp -->

```solidity
function setUp() public override {
    if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) return; // opt in: ANVIL_RPC_URL
    anvil = getFhevmChain("local", "anvil");
    alice = makeAddr("alice");
    hasNode = true;
}
```

The test runs only when `ANVIL_RPC_URL` gives a node's URL. `getFhevmChain("local", "anvil")` returns the `anvil`
alias's cleartext stack, with that URL.

Then fork the node with `fhevm.createSelectFork`, and test as in memory:

<!-- source: test/anvil/AnvilFork.t.sol#forkAnvil -->

```solidity
function test_forkAnvilAndTheStackIsThere() public {
    vm.skip(!hasNode);

    fhevm.createSelectFork(anvil);

    assertEq(block.chainid, 31337);
    assertGt(ACL_ADDRESS.code.length, 0, "the stack is in the fork");
    assertTrue(LibFhevmProtocol.currentConfig().isCleartext, "and it is the cleartext one");
    assertEq(LibFhevmProtocol.currentConfig().acl, ACL_ADDRESS);
    assertGt(_nodeCodeSize(ACL_ADDRESS), 0, "and on the NODE, not just in the fork");

    FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();
    (externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);
    vm.prank(alice);
    counter.increment(v, proof);
    assertEq(decryptPublic(counter.getCount()), 5, "encrypt, call, decrypt: on anvil");
}
```

When `fhevm.createSelectFork` returns, the stack is ready, in the fork and on the node. A contract that inherits
`ZamaEthereumConfig` needs no setup: on chain 31337, the configuration gives the cleartext
stack's addresses. Run the test with the node's URL:

```sh
ANVIL_RPC_URL=http://127.0.0.1:8545 forge test
```

## Fork the node before any use of FHEVM

On a node that already holds the stack, a use of FHEVM before the first fork breaks the fork itself.
[Use FHEVM after the first fork](../../concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) explains
why. `anvil` is the chain that `getFhevmChain("local", "anvil")` returns, and `SumDapp` adds 3 and 4 and stores the sum.

{% tabs %}
{% tab title="Do" %}
```solidity
fhevm.createSelectFork(anvil); // before any use of FHEVM in the test

SumDapp onFork = new SumDapp(fhevm.protocol());
onFork.computeSum();

assertEq(plaintextOf(onFork.sum()), 7);
```
{% endtab %}
{% tab title="Avoid" %}
```solidity
SumDapp inMemory = new SumDapp(fhevm.protocol());
inMemory.computeSum();

try fhevm.createSelectFork(anvil) {
    fail("the fork of a node holding the stack worked after a use in memory");
} catch (bytes memory reason) {
    // ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT
    assertTrue(vm.indexOf(string(reason), NOT_A_HOST_CONTRACT) != type(uint256).max, string(reason));
}
```
{% endtab %}
{% endtabs %}

[Fork before any use of FHEVM](test-on-a-chain-without-fhevm.md#fork-before-any-use-of-fhevm) lists what to do and
what to avoid.

## Reuse the node's stack

The first fork of an empty node does three things:

1. The library finds no code at the `FHEVMExecutor` address, and the node answers `anvil_nodeInfo`.
2. The library deploys the cleartext stack into the fork, with the same deployer and addresses as in memory.
3. The library writes the stack onto the node with `anvil_setCode`, `anvil_setStorageAt`, and `anvil_setNonce`.

The next fork of the node finds the stack and deploys nothing, so the deployer's nonce does not change:

<!-- source: test/anvil/AnvilFork.t.sol#secondFork -->

```solidity
function test_aSecondForkFindsTheStack() public {
    vm.skip(!hasNode);

    fhevm.createSelectFork(anvil);
    uint256 nonceAfterFirst = _nodeNonce(DEPLOYER_ADDRESS);
    assertGt(nonceAfterFirst, 0, "the deployer deployed (in the fork, and mirrored)");

    uint256 second = fhevm.createSelectFork(anvil);
    assertEq(fhevm.activeFork(), second);
    assertEq(_nodeNonce(DEPLOYER_ADDRESS), nonceAfterFirst, "found, not deployed again");
    assertGt(ACL_ADDRESS.code.length, 0);

    FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();
    (externalEuint32 v, bytes memory proof) = encryptUint32(7, address(counter), alice);
    vm.prank(alice);
    counter.increment(v, proof);
    assertEq(decryptPublic(counter.getCount()), 7);
}
```

A second test run, a script, or a teammate on the same node also finds the stack.

> [!WARNING]
> Tests that fork one node share its state, and Forge runs them in parallel. Do not assert on the node's state when
> another test can write to it at the same time.

## Use another port or a remote node

If the node answers at another URL, give it in `ANVIL_RPC_URL`. The test does not change:

```sh
anvil --port 8546
ANVIL_RPC_URL=http://127.0.0.1:8546 forge test
```

To set the URL once, declare the alias in `foundry.toml`:

```toml
[rpc_endpoints]
anvil = "http://127.0.0.1:8546"
```

A remote node works the same way, such as a shared development node, a CI node, or a teammate's node. Give its URL in
`ANVIL_RPC_URL`. If the node already holds the cleartext stack at the usual addresses, the library uses it and deploys
nothing.

To give the remote node its own alias, declare the alias in `[rpc_endpoints]` and fork with
`fhevm.createSelectFork(cleartextChain("<alias>"))`. `cleartextChain` takes the chain id from the fork. If it is not
31337, a production contract's `ZamaConfig` has no addresses for it: see
[Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md). For a stack at other addresses, register them
with `setFhevmChain`: [Chains and RPC](../../reference/chains-and-rpc.md) describes the fields.

The library writes the stack onto a node only when the node answers `anvil_nodeInfo`. On any other node, the stack
exists in the fork only, and each new fork deploys it again.

## Keep the node unchanged

To deploy the stack into the fork only, turn the mirror off before the fork. The mirror is on by default:

<!-- source: test/anvil/AnvilFork.t.sol#mirrorOff -->

```solidity
function test_mirrorOffLeavesTheNodeUntouched() public {
    vm.skip(!hasNode);
    fhevm.setAnvilMirror(false);
    assertFalse(fhevm.anvilMirror());

    fhevm.createSelectFork(anvil);

    assertGt(ACL_ADDRESS.code.length, 0, "in the fork");
    assertTrue(LibFhevmProtocol.currentConfig().isCleartext, "and it is the cleartext one");
    assertEq(fvm.getNonce(DEPLOYER_ADDRESS), 13, "deployed in the fork by the canonical sequence");
}
```

`fvm` is the Forge cheatcode contract, like `vm`, that `TestFhevm` inherits. 13 is `DEPLOYER_ADDRESS`'s nonce after
the stack deployment.

Turn the mirror off on a node that you do not own, or when each test must start from the same empty node.

## Start again from an empty node

`anvil_reset` puts the node back to its genesis state. The next fork finds no stack, so it deploys and writes the stack
again:

<!-- source: test/anvilMirror/AnvilMirror.t.sol#resetNode -->

```solidity
function test_aSecondMirrorAfterTheNodeIsResetSurvives() public {
    vm.skip(!hasNode);

    fhevm.createSelectFork(anvil);
    assertGt(_nodeCodeSize(ACL_ADDRESS), 0, "the first mirror put the stack on the node");

    vm.rpc(anvil.rpcUrl, "anvil_reset", "[]");
    assertEq(_nodeCodeSize(ACL_ADDRESS), 0, "the node is back at genesis");
    assertEq(_nodeNonce(DEPLOYER_ADDRESS), 0, "and so is the deployer");

    fhevm.createSelectFork(anvil);
    assertGt(_nodeCodeSize(ACL_ADDRESS), 0, "the second mirror put it back");

    FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();
    (externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);
    vm.prank(alice);
    counter.increment(v, proof);
    assertEq(decryptPublic(counter.getCount()), 5, "the twice-mirrored stack computes");
}
```

> [!WARNING]
> A reset deletes the state that other tests rely on. Run a test that resets the node on a node that no other test uses.

## Learn more

- [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md)
- [Set the RPC URL](fork-a-public-chain.md#set-the-rpc-url)
- [Chains and RPC](../../reference/chains-and-rpc.md)
- [API reference](../../../reference/)
