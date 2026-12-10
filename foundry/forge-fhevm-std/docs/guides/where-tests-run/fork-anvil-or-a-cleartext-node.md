---
title: Fork anvil or a cleartext node
description: Fork a local anvil node or a remote node that runs the cleartext stack, and choose whether the library writes the stack onto the node.
---

# Fork anvil or a cleartext node

A fresh anvil node has no FHEVM protocol. When a test forks the node, the library deploys the cleartext stack into the
fork, and writes the stack onto the node, so that the stack stays after the test. A remote node that already holds the
cleartext stack at the usual addresses works the same way.

## Start anvil

In a separate terminal, start a node:

```sh
anvil
```

The node answers at `http://127.0.0.1:8545`, the built-in URL of the `anvil` alias.

## Fork the node

Name the node in `setUp`:

<!-- source: test/anvil/AnvilFork.t.sol#anvilSetUp -->

```solidity
function setUp() public override {
    if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) return; // opt in: ANVIL_RPC_URL
    anvil = getFhevmChain("local", "anvil"); // ANVIL_RPC_URL resolves through the alias
    alice = makeAddr("alice");
    hasNode = true;
}
```

The test runs only when the run gives the URL of a node in `ANVIL_RPC_URL`. `getFhevmChain("local", "anvil")` returns
the cleartext stack of the `anvil` alias, with that URL.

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
`ZamaEthereumConfig` needs no setup: on chain 31337, the configuration gives the addresses of the cleartext stack. Run
the test:

```sh
ANVIL_RPC_URL=http://127.0.0.1:8545 forge test --match-path test/anvil/AnvilFork.t.sol --match-test '^test_forkAnvilAndTheStackIsThere\('
```

> [!WARNING]
> Select the fork of the node in `setUp`, or as the first statement of the test, before any SDK call and before any
> call to a contract that uses FHE. A use of FHEVM before the first fork is not supported, and its results are
> undefined: on a node that already holds the stack, the fork fails. [Use FHEVM after the first fork](../../concepts/local-and-forked-stacks.md#use-fhevm-after-the-first-fork) lists what to do and what to avoid.

## Reuse the stack of the node

The first fork of an empty node does three things:

1. The library finds no code at the address of the `FHEVMExecutor` contract, and the node answers `anvil_nodeInfo`.
2. The library deploys the cleartext stack into the fork, with the same deployer and the same addresses as in memory.
3. The library writes the stack onto the node, with `anvil_setCode`, `anvil_setStorageAt`, and `anvil_setNonce`.

The next fork of the node finds the stack and deploys nothing:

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

A second fork of the same node finds the stack and deploys nothing: the nonce of the deployer does not change. Run the
test:

```sh
ANVIL_RPC_URL=http://127.0.0.1:8545 forge test --match-path test/anvil/AnvilFork.t.sol --match-test '^test_aSecondForkFindsTheStack\('
```

A second test run, a script, or a teammate on the same node also finds the stack.

> [!WARNING]
> Tests that fork one node share its state. Forge runs tests in parallel, and the node keeps what each test writes
> onto it. Do not assert on the state of the node in one test when another test can write to the node at the same
> time.

## Use another port or a remote node

If the node answers at another URL, give the URL in `ANVIL_RPC_URL`. The test does not change:

```sh
anvil --port 8546
ANVIL_RPC_URL=http://127.0.0.1:8546 forge test --match-path test/anvil/AnvilFork.t.sol
```

To set the URL once, declare the alias in `foundry.toml`:

```toml
[rpc_endpoints]
anvil = "http://127.0.0.1:8546"
```

A remote node works the same way: a shared development node, a node in CI, or the node of a teammate. Give its URL in
`ANVIL_RPC_URL`. If the node already holds the cleartext stack at the usual addresses, the library uses that stack and
deploys nothing.

To give the remote node an alias of its own, declare the alias in `[rpc_endpoints]`, and fork the node with
`fhevm.createSelectFork(cleartextChain("<alias>"))`. `cleartextChain` takes the chain id from the fork. If that chain
id is not 31337, the `ZamaConfig` of a production contract has no addresses for it: see
[Give a contract its FHEVM stack](give-a-contract-its-fhevm-stack.md). For a stack at other addresses, register the
addresses with `setFhevmChain`: [Chains and RPC](../../reference/chains-and-rpc.md) describes the fields.

The library writes the stack onto a node only when the node answers `anvil_nodeInfo`. On a node that is not anvil, the
stack exists in the fork only, and each new fork deploys the stack again.

## Keep the node unchanged

To deploy the stack into the fork only, turn the mirror off before the fork:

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

`fhevm.setAnvilMirror(false)` turns the mirror off, and `fhevm.anvilMirror()` returns the current setting. The mirror is
on by default. `fvm` is the Forge cheat-code contract, as `vm`, that `TestFhevm` inherits. 13 is the nonce of
`DEPLOYER_ADDRESS` after the deployment of the stack. Run the test:

```sh
ANVIL_RPC_URL=http://127.0.0.1:8545 forge test --match-path test/anvil/AnvilFork.t.sol --match-test '^test_mirrorOffLeavesTheNodeUntouched\('
```

Turn the mirror off on a node that you do not own, or when each test must start from the same empty node.

## Start again from an empty node

`anvil_reset` puts the node back to its genesis state. The next fork finds no stack, and deploys and writes the stack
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

`anvil_reset` deletes the state of the node, and the next fork deploys the stack again. A reset also deletes the state
that other tests rely on: run this kind of test on a node that no other test uses.

```sh
anvil --port 8548
ANVIL_RPC_URL=http://127.0.0.1:8548 forge test --match-path test/anvilMirror/AnvilMirror.t.sol --match-test '^test_aSecondMirrorAfterTheNodeIsResetSurvives\('
```

## Learn more

- [Fork a public chain](fork-a-public-chain.md): the order in which the library finds an RPC URL.
- [Test on a chain without FHEVM](test-on-a-chain-without-fhevm.md): the cleartext stack on a fork of a chain with
  no FHEVM protocol.
- [Chains and RPC](../../reference/chains-and-rpc.md): the built-in chains and `setFhevmChain`.
- The [API reference](../../../reference/) of `@fhevm/forge`.
