---
title: Read values without permission
description: Read the cleartext behind a handle with plaintextOf, hasPlaintext and tryPlaintextOf, and turn a raw bytes32 into a handle.
---

# Read values without permission

`plaintextOf` returns the cleartext behind a handle and checks no ACL permission. Use it to debug a contract: check a
computation's result before the contract grants a permission, or when no account may decrypt the value.

> [!NOTE]
> `plaintextOf` proves the computation, not that an account may read the value. To test a permission, decrypt.

To expect a revert from `plaintextOf` or a `to` function, wrap it in an external function: see
[Expect a revert from an SDK call](test-permissions-and-reverts.md#expect-a-revert-from-an-sdk-call).

## Read the value behind a handle

<!-- source: test/examples/FHECounterDebugger.t.sol#readWithoutPermission -->

```solidity
function test_readsACountNobodyIsAllowedToDecrypt() public {
    (externalEuint32 five, bytes memory proof) = encryptUint32(5, address(counter), alice);
    vm.prank(alice);
    counter.incrementNotPubliclyDecryptable(five, proof);

    euint32 count = counter.getCount();

    vm.expectRevert();
    this.decryptPublicExternally(count);

    assertEq(plaintextOf(count), 5);
}

function decryptPublicExternally(euint32 value) external returns (uint32) {
    return decryptPublic(value);
}
```

The count is not publicly decryptable, so `decryptPublic` reverts, but `plaintextOf` still returns 5. The result
follows the handle's type: `uint32` for an `euint32`, `bool` for an `ebool`, `address` for an `eaddress`.

## Check that the stack holds a value

`plaintextOf` reverts when the stack holds no cleartext for the handle. `hasPlaintext` answers with a `bool` and never
reverts:

<!-- source: test/testFhevm/HasPlaintext.t.sol#storedValue -->

```solidity
function test_aStoredValueHasAPlaintext() public {
    (externalEuint64 input, bytes memory proof) = encryptUint64(7, address(vault), alice);
    vm.prank(alice);
    vault.setEUint64(input, proof);

    assertTrue(hasPlaintext(vault.eUint64()));
    assertEq(plaintextOf(vault.eUint64()), 7);
}
```

`hasPlaintext` returns `false` for the zero handle, for a handle of another chain, and for a handle that the stack never
computed. The zero handle is the value of an encrypted variable that the contract never wrote, such as a balance that
nobody credited. On it, `plaintextOf` reverts with `CleartextErrorHandleUninitialized`:

<!-- source: test/testFhevm/HasPlaintext.t.sol#zeroWord -->

```solidity
function test_theZeroWordHasNoPlaintextAndReadsAreRefusedByName() public {
    euint64 never = euint64.wrap(bytes32(0));
    assertFalse(FHE.isInitialized(never), "what the dApp can check on chain");
    assertFalse(hasPlaintext(never), "what the stack knows: nothing");

    vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorHandleUninitialized.selector, bytes32(0)));
    this.plaintextOfExternally(never);
}
```

## Tell a stored zero from a missing value

`tryPlaintextOf` never reverts: it returns `exists` and `clear`. A stored 0 and a missing value both give a `clear` of
0, so read `exists` to tell them apart:

<!-- source: test/testFhevm/TryPlaintextOf.t.sol#storedZeroVsNoValue -->

```solidity
function test_tryPlaintextOfTellsAStoredZeroFromNoValue() public {
    (externalEuint64 zero, bytes memory proof) = encryptUint64(0, address(vault), alice);
    vm.prank(alice);
    vault.setEUint64(zero, proof);

    (bool exists, uint64 clear) = tryPlaintextOf(vault.eUint64());
    assertTrue(exists);
    assertEq(clear, 0);

    (exists, clear) = tryPlaintextOf(euint64.wrap(bytes32(0)));
    assertFalse(exists);
    assertEq(clear, 0);
}
```

## Turn a raw `bytes32` into a handle

A handle that you read from storage, decode from an event, or copy from a trace is a `bytes32`. Convert it with its
type's function: `toEbool`, `toEuint8`, `toEuint16`, `toEuint32`, `toEuint64`, `toEuint128`, `toEuint256`, or
`toEaddress`.

<!-- source: test/internal/HandleConversion.t.sol#ownType -->

```solidity
function test_aHandleConvertsToItsOwnType() public {
    resetHCU();
    bytes32 raw = euint32.unwrap(dapp.setClearEuint32(7, false));

    euint32 typed = toEuint32(raw);

    assertEq(plaintextOf(typed), 7, "the value survives the round trip through bytes32");
}
```

A conversion checks the handle first, and reverts in these cases:

- The handle is the zero handle.
- The handle comes from another chain.
- The handle has another type than the one you ask for.
- The handle is an input handle, such as `encryptUint32` returns. Convert an input handle with `toExternalEbool`,
  `toExternalEuint8`, and the other `toExternal` functions.

A type mismatch reverts with a message that names the handle, the type you asked for, and the handle's type:

<!-- source: test/internal/HandleConversion.t.sol#wrongType -->

```solidity
function test_RevertIf_theHandleIsAnotherType() public {
    resetHCU();
    bytes32 raw32 = euint32.unwrap(dapp.setClearEuint32(7, false));

    vm.expectRevert(bytes(LibFhevmFail.handleTypeMismatch(raw32, "euint64", "euint32")));
    this.toEuint64Externally(raw32);
}
```

## Learn more

- [Test permissions and reverts](test-permissions-and-reverts.md): assert that a read without permission reverts.
- [Handle values from before the fork](../forking/handle-values-from-before-the-fork.md): why `plaintextOf` can revert
  on a fork.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md)
- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles)
