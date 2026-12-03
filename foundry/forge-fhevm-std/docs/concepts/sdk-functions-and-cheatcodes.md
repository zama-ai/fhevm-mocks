---
title: SDK functions and cheatcodes
description: Why vm.expectRevert and vm.prank cannot target an SDK function of @fhevm/forge, and how to write the test.
---

# SDK functions and cheatcodes

> [!WARNING]
> `vm.expectRevert` cannot catch the revert of an SDK function called directly, such as `decryptPublic`, `decrypt` or
> `plaintextOf`: the test fails with `next call did not revert as expected`. Call the SDK function through an external
> function of the test.

## What fails

```solidity
euint32 count = counter.getCount();
vm.expectRevert();
decryptPublic(count); // fails: next call did not revert as expected
```

The decryption does revert: with no `vm.expectRevert`, the same test fails with
`CleartextErrorHandleNotAllowedForPublicDecryption`. `vm.expectRevert` never sees that revert.

## Why

Every SDK function of `TestFhevm` is internal: the functions that encrypt, decrypt, and read a value, the fork
functions, and the HCU functions. Calling an internal function is not a call: the function runs inside the test, and
makes several calls of its own to the `fhevm` contract of the library.

`vm.expectRevert` and `vm.prank` apply to the next call only. The first call that an SDK function makes opens the
gas-free scope of the library, and that call succeeds. So the cheatcode applies to that first call, not to the call
that reverts.

Putting the reverting call first would not help. `vm.expectRevert` would catch the revert of that call, then let the
SDK function run on with no result, and the SDK function would fail later, inside the test, where `vm.expectRevert`
does not look. An internal function that makes calls never fits `vm.expectRevert`. The Forge setting
`allow_internal_expect_revert` does not change this for an SDK function, and the internal helpers of forge-std that make
calls, such as `deal`, have the same limitation.

## Expect a revert of an SDK function

Wrap the SDK function in an external function of the test, and call that function through `this`. The whole SDK
function is then one call, and the revert of the SDK function is the revert of that call:

```solidity
euint32 count = counter.getCount();
vm.expectRevert();
this.decryptPublicExternally(count); // one call: the revert of the decryption is the revert of this call

function decryptPublicExternally(euint32 value) external returns (uint32) {
    return decryptPublic(value);
}
```

The same wrapper works for every SDK function that can revert.

## The accessors of `Plaintexts` and `EncryptedInput`

The accessors, as `uint32At` of `Plaintexts` or `externalEuint32At` of `EncryptedInput`, make no call at all: the
revert happens inside the test. Forge then fails the test with another message:

```solidity
vm.expectRevert();
clears.uint32At(5); // fails: call didn't revert at a lower depth than cheatcode call depth
```

The external wrapper works here too. For an accessor, and only for an accessor, the Forge setting
`allow_internal_expect_revert` works as well, set for one test:

```solidity
/// forge-config: default.allow_internal_expect_revert = true
function test_anIndexOutOfBoundsReverts() public {
    vm.expectRevert();
    clears.uint32At(5);
}
```

## Arm `vm.prank` after the SDK calls

The SDK calls take a pending `vm.prank` too. Encrypt first, then arm the prank, right before the call that the prank is
for:

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // encrypt first
vm.prank(alice); // then arm the prank
counter.increment(v, proof); // sent by Alice
```

With `vm.prank` before `encryptUint32`, the encryption takes the prank, the test sends `increment`, and `increment`
reverts with `InvalidSigner`.

## Learn more

- [Test permissions and reverts](../guides/testing/test-permissions-and-reverts.md): the same rules, with a test for
  each case.
