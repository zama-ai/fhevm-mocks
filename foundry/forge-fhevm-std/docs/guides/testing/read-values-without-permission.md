---
title: Read values without permission
description: Read the cleartext behind a handle in a test with plaintextOf, hasPlaintext and tryPlaintextOf, and turn a raw bytes32 into a handle.
---

# Read values without permission

`plaintextOf` returns the cleartext behind a handle, and checks no ACL permission. Use `plaintextOf` to debug a
contract: check the result of a computation before the contract grants a permission, or when no account may decrypt the
value.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

> [!IMPORTANT]
> `plaintextOf` skips the permission check that `decrypt` and `decryptPublic` make. A test that reads a value with
> `plaintextOf` proves the computation, not that an account may read the value. To test a permission, decrypt.

## Read the value behind a handle

<!-- source: test/examples/FHECounterDebugger.t.sol#readWithoutPermission -->

```solidity
function test_readsACountNobodyIsAllowedToDecrypt() public {
    (externalEuint32 five, bytes memory proof) = encryptUint32(5, address(counter), alice);
    vm.prank(alice);
    counter.incrementNotPubliclyDecryptable(five, proof);

    // `counter.getCount()` is itself an external call, so read it BEFORE arming `expectRevert`.
    euint32 count = counter.getCount();

    vm.expectRevert();
    this.decryptPublicExternally(count);

    assertEq(plaintextOf(count), 5);
}

/// External so that `vm.expectRevert` has a call frame to catch.
function decryptPublicExternally(euint32 value) external returns (uint32) {
    return decryptPublic(value);
}
```

`plaintextOf` reads the value behind a handle with no permission check. Here `_count` is not publicly decryptable, so
`decryptPublic` reverts, and `plaintextOf` returns 5. The type of the result follows the type of the handle: `uint32`
for an `euint32`, `bool` for an `ebool`, `address` for an `eaddress`.

```sh
forge test --match-path test/examples/FHECounterDebugger.t.sol --match-test '^test_readsACountNobodyIsAllowedToDecrypt\('
```

## Check that the stack holds a value

`plaintextOf` reverts when the stack holds no cleartext for the handle. `hasPlaintext` answers the same question with a
`bool`, and never reverts:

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

`hasPlaintext` is true for a value that the stack holds, and `plaintextOf` returns that value.

```sh
forge test --match-path test/testFhevm/HasPlaintext.t.sol --match-test '^test_aStoredValueHasAPlaintext\('
```

`hasPlaintext` returns `false` for the zero handle, for a handle of another chain, and for a handle that the stack never
computed. The zero handle is the value of an encrypted variable that the contract never wrote, such as a balance that
nobody credited. On the zero handle, `plaintextOf` reverts with an error that names the problem:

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

The zero handle holds no value: `hasPlaintext` is false, and `plaintextOf` reverts with
`CleartextErrorHandleUninitialized`. The test calls `plaintextOf` through `this`, because `vm.expectRevert` catches only
an external call.

```sh
forge test --match-path test/testFhevm/HasPlaintext.t.sol --match-test '^test_theZeroWordHasNoPlaintextAndReadsAreRefusedByName\('
```

## Tell a stored zero from a missing value

`tryPlaintextOf` never reverts: the function returns `exists` and `clear`. A stored 0 and a missing value both give a
`clear` of 0, so read `exists` to tell them apart:

<!-- source: test/testFhevm/TryPlaintextOf.t.sol#storedZeroVsNoValue -->

```solidity
function test_tryPlaintextOfTellsAStoredZeroFromNoValue() public {
    // Alice stores an encrypted 0 in `vault`.
    (externalEuint64 zero, bytes memory proof) = encryptUint64(0, address(vault), alice);
    vm.prank(alice);
    vault.setEUint64(zero, proof);

    // A stored 0: the value exists, and the value is 0.
    (bool exists, uint64 clear) = tryPlaintextOf(vault.eUint64());
    assertTrue(exists);
    assertEq(clear, 0);

    // No value: the zero handle. `clear` is 0 too, but `exists` is false.
    (exists, clear) = tryPlaintextOf(euint64.wrap(bytes32(0)));
    assertFalse(exists);
    assertEq(clear, 0);
}
```

```sh
forge test --match-path test/testFhevm/TryPlaintextOf.t.sol --match-test '^test_tryPlaintextOfTellsAStoredZeroFromNoValue\('
```

## Turn a raw `bytes32` into a handle

A handle that you read from storage, decode from an event, or copy from a trace is a `bytes32`. Convert it with the
function of its type: `toEbool`, `toEuint8`, `toEuint16`, `toEuint32`, `toEuint64`, `toEuint128`, `toEuint256`, or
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

`toEuint32` turns a raw `bytes32` back into an `euint32`, when the handle holds an `euint32`. The round trip keeps the
value 7.

```sh
forge test --match-path test/internal/HandleConversion.t.sol --match-test '^test_aHandleConvertsToItsOwnType\('
```

A conversion checks the handle before it wraps the handle, and reverts in these cases:

- The handle is the zero handle.
- The handle comes from another chain.
- The handle has another type than the type that you ask for.
- The handle is an input handle, as `encryptUint32` returns. Convert an input handle with `toExternalEbool`,
  `toExternalEuint8`, and the other `toExternal` functions.

<!-- source: test/internal/HandleConversion.t.sol#wrongType -->

```solidity
function test_RevertIf_theHandleIsAnotherType() public {
    resetHCU();
    bytes32 raw32 = euint32.unwrap(dapp.setClearEuint32(7, false));

    vm.expectRevert(bytes(LibFhevmFail.handleTypeMismatch(raw32, "euint64", "euint32")));
    this.toEuint64Externally(raw32);
}
```

A conversion to another type reverts, with a message that names the handle, the type that you asked for, and the type of
the handle. The test calls `toEuint64` through `this`, because `vm.expectRevert` catches only an external call.

```sh
forge test --match-path test/internal/HandleConversion.t.sol --match-test '^test_RevertIf_theHandleIsAnotherType\('
```

## Learn more

- [Test permissions and reverts](test-permissions-and-reverts.md): assert that a read without permission reverts.
- [Handle values from before the fork](../where-tests-run/handle-values-from-before-the-fork.md): on a fork,
  `plaintextOf` can revert for a value that the chain computed before the fork.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md): what a handle holds.
- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles), in the protocol docs.
