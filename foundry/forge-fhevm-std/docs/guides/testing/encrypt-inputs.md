---
title: Encrypt inputs
description: Encrypt one or several values for a contract call, and read an EncryptedInput's handles and proof.
---

# Encrypt inputs

A contract function that takes an encrypted input receives an external handle, such as `externalEuint32`, and an input
proof. In a test, `@fhevm/forge` builds both, as a client does.

Every encrypt function takes two addresses: the contract that calls `FHE.fromExternal`, and the account that sends the
transaction.

> [!NOTE]
> The proof is valid only for that contract and that account: send the call with `vm.prank(user)`, or `FHE.fromExternal` reverts.

## Encrypt one value

Call the encrypt function of the type: `encryptBool`, `encryptUint8`, `encryptUint16`, `encryptUint32`, `encryptUint64`,
`encryptUint128`, `encryptUint256`, or `encryptAddress`. Each one returns the external handle and the input proof.

<!-- source: test/examples/encrypt/EncryptSingleValue.t.sol#encryptUint32 -->

```solidity
function test_encryptUint32() public {
    address alice = makeAddr("alice");
    Vault vault = new Vault();

    (externalEuint32 handle, bytes memory proof) = encryptUint32(uint32(424242), address(vault), alice);

    vm.prank(alice);
    vault.setEUint32(handle, proof);

    assertEq(decryptPublic(vault.eUint32()), uint32(424242));
}
```

`Vault` makes the value public, so the test reads it back with `decryptPublic`.

## Encrypt several values in one input

To send several values under one proof, tag each value with its type, then call `encryptValues`. The `tv` functions tag
a value: `tvBool`, `tvUint8`, `tvUint16`, `tvUint32`, `tvUint64`, `tvUint128`, `tvUint256`, and `tvAddress`.

<!-- source: test/examples/encrypt/EncryptValues.t.sol#example -->

```solidity
function test_encryptValues() public {
    address alice = makeAddr("alice");
    Vault vault = new Vault();

    EncryptedInput memory input = encryptValues(tvUint32(7), tvUint64(9), address(vault), alice);

    vm.startPrank(alice);
    vault.setEUint32(input.externalEuint32At(0), input.inputProof());
    vault.setEUint64(input.externalEuint64At(1), input.inputProof());
    vm.stopPrank();

    assertEq(decryptPublic(vault.eUint32()), 7);
    assertEq(decryptPublic(vault.eUint64()), 9);
}
```

`encryptValues` returns an `EncryptedInput`: one handle per value, in the order you passed them, and one proof for all.

`encryptValues` takes one to five typed values as arguments. For more, or for a count that the test computes, pass a
`TypedValue[]` array:

<!-- source: test/examples/encrypt/EncryptValues.t.sol#array -->

```solidity
function test_encryptValuesFromAnArray() public {
    address alice = makeAddr("alice");
    Vault vault = new Vault();

    TypedValue[] memory values = new TypedValue[](2);
    values[0] = tvBool(true);
    values[1] = tvAddress(address(0xA11CE));
    EncryptedInput memory input = encryptValues(values, address(vault), alice);

    vm.startPrank(alice);
    vault.setEBool(input.externalEboolAt(0), input.inputProof());
    vault.setEAddress(input.externalEaddressAt(1), input.inputProof());
    vm.stopPrank();

    assertTrue(decryptPublic(vault.eBool()));
    assertEq(decryptPublic(vault.eAddress()), address(0xA11CE));
}
```

An input has a real client's limits: at most 254 values and 2048 encrypted bits. An `ebool` counts as 2 bits, and each
other type as its width (160 for an `eaddress`). A larger input reverts with `TooManyInputs` or `TooManyBits`. To send
more, encrypt several inputs.

## Read an `EncryptedInput`'s handles and proof

Read handle `i` with its type's accessor, such as `externalEuint32At(i)` or `externalEboolAt(i)`. Read the proof with
`inputProof()`. `length()` gives the number of values, and `typeNameAt(i)` the type of value `i`.

<!-- source: test/examples/encryptedInput/EncryptedInput.t.sol#getters -->

```solidity
function test_readEveryPartOfAnInput() public {
    address alice = makeAddr("alice");
    Vault vault = new Vault();

    EncryptedInput memory input =
        encryptValues(tvUint32(7), tvBool(true), tvAddress(address(0xA11CE)), address(vault), alice);

    assertEq(input.length(), 3);
    assertEq(input.typeNameAt(0), "euint32");
    assertEq(input.typeNameAt(1), "ebool");
    assertEq(input.typeNameAt(2), "eaddress");

    externalEuint32 amount = input.externalEuint32At(0);
    externalEbool flag = input.externalEboolAt(1);
    externalEaddress owner = input.externalEaddressAt(2);
    bytes memory proof = input.inputProof();

    vm.startPrank(alice);
    vault.setEUint32(amount, proof);
    vault.setEBool(flag, proof);
    vault.setEAddress(owner, proof);
    vm.stopPrank();

    assertEq(input.chainId(), block.chainid);
    assertEq(input.version(), 0);
    assertEq(input.abiEncoded().length, 32 * input.length());
}
```

An accessor of another type reverts with `TypeMismatch`, and an index past the end reverts with `IndexOutOfBounds`.

## Learn more

- [Decrypt a public value](decrypt-publicly.md) and [Decrypt as a user](decrypt-as-a-user.md): read the values back.
- [Encryption](../../../reference/encrypt/): every encrypt function, the `tv` functions, and the `bytes` form of
  `encryptValues`.
- [Encrypted inputs](../../../reference/encryptedInput/): every `EncryptedInput` accessor.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md)
