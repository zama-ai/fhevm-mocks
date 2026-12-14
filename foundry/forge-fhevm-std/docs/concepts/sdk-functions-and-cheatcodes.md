---
title: SDK functions and cheatcodes
description: Why vm.expectRevert and vm.prank cannot target an SDK function of @fhevm/forge.
---

# SDK functions and cheatcodes

`vm.expectRevert` and `vm.prank` apply to the next call. An SDK function of `@fhevm/forge` is not a call, so these
cheatcodes cannot target one.

## SDK functions are internal

Every `TestFhevm` SDK function is internal: the encrypt, decrypt, and read functions, the fork functions, and the HCU
functions. An internal function runs inside the test and makes several calls of its own to the library's `fhevm`
contract.

The first of those calls opens the library's gas-free scope, and it succeeds. A pending cheatcode applies to that
call, not to the one that reverts:

```solidity
euint32 count = counter.getCount();
vm.expectRevert();
decryptPublic(count); // fails: next call did not revert as expected
```

The decryption does revert. Without `vm.expectRevert`, the same test fails with
`CleartextErrorHandleNotAllowedForPublicDecryption`.

Putting the reverting call first inside the SDK function would not help. `vm.expectRevert` would catch that revert,
then the SDK function would fail later, inside the test, where `vm.expectRevert` does not look. Forge's
`allow_internal_expect_revert` setting does not change this. forge-std's internal helpers that make calls, such as
`deal`, share the limitation.

`vm.prank` behaves the same way: an SDK call made after `vm.prank` takes the prank, and the next contract call does not.

## Accessors make no call

The `Plaintexts` and `EncryptedInput` accessors, such as `uint32At` or `externalEuint32At`, make no call at all. When
one reverts, Forge fails the test with `call didn't revert at a lower depth than cheatcode call depth`. Because no call
is involved, `allow_internal_expect_revert` works for accessors.

## Learn more

- [Test permissions and reverts](../guides/testing/test-permissions-and-reverts.md#expect-a-revert-from-an-sdk-call):
  expect the revert of an SDK function or an accessor.
- [Flags](../reference/flags.md): which functions need the wrapper.
