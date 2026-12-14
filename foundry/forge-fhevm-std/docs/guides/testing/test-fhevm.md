---
title: Write a test contract with TestFhevm
description: Inherit TestFhevm instead of forge-std's Test, override setUp, and call @fhevm/forge functions with no other import.
---

# Write a test contract with TestFhevm

A test contract inherits `TestFhevm` instead of forge-std's `Test`. `TestFhevm`
inherits `Test`, so `vm`, `makeAddr`, and the `assert` functions work as usual, and its constructor deploys the
cleartext FHEVM stack before Forge calls `setUp`.

## Inherit TestFhevm

<!-- source: test/examples/testFhevm/WriteATest.t.sol#testContract -->

```solidity
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

contract VaultTest is TestFhevm {
    Vault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new Vault();
        alice = makeAddr("alice");
    }

    function test_storeAnEncryptedValue() public {
        (externalEuint32 handle, bytes memory proof) = encryptUint32(uint32(42), address(vault), alice);

        vm.prank(alice);
        vault.setEUint32(handle, proof);

        assertEq(decryptPublic(vault.eUint32()), uint32(42));
    }
}
```

`Vault` stores an encrypted `uint32` and makes it public.

## Override setUp

Declare `setUp` as `override` and call `super.setUp()` first, as with forge-std's `Test`. The stack is already
deployed, so `setUp` can store encrypted values:

<!-- source: test/examples/testFhevm/SetUp.t.sol#setUp -->

```solidity
function setUp() public override {
    super.setUp();
    values = new EncryptedValues();
    values.store(makeAddr("alice"));
}
```

> [!NOTE]
> `super.setUp()` does nothing in this release. Call it anyway: a later release can add work there.

## What a test gets without other imports

Functions and constants:

- the encrypt functions, such as `encryptUint32` and `encryptValues`: [Encrypt inputs](encrypt-inputs.md);
- `decrypt`: [Decrypt as a user](decrypt-as-a-user.md);
- `decryptPublic`: [Decrypt a public value](decrypt-publicly.md);
- the cheats, such as `plaintextOf` and `getHCU`: [Read values without permission](read-values-without-permission.md)
  and [Measure HCU](measure-hcu.md);
- the chain functions, such as `getFhevmChain`: [Chains and RPC](../../reference/chains-and-rpc.md);
- `fhevm`, which forks and snapshots the chain: [Fork a public chain](../forking/fork-a-public-chain.md).

Types: `EncryptedInput`, `Plaintexts`, `SignedDecryptionPermit`, `TransportKeypair`, and `TypedValue`.

## Learn more

- [TestFhevm](../../../reference/testFhevm/): every function, constant, and type a test gets.
- [Encrypt inputs](encrypt-inputs.md)
