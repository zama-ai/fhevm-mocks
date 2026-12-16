---
title: Test permissions and reverts
description: Assert input and ACL errors with vm.expectRevert, and keep SDK calls out of a pranked or expected call.
---

# Test permissions and reverts

An FHEVM contract reverts with a custom error when an input belongs to another account, or when the contract uses a
handle it has no permission on. Assert these errors with forge-std's `vm.expectRevert` cheatcodes.

## Expect an input verifier error

<!-- source: test/examples/FHECounterOnBehalf.t.sol#wrongSender -->

```solidity
function test_bobCannotUseAlicesInput() public {
    assertEq(euint32.unwrap(counter.getCount()), bytes32(0));

    (externalEuint32 one, bytes memory proof) = _encryptOneForAlice(1);

    vm.expectPartialRevert(INVALID_SIGNER);
    vm.prank(bob);
    counter.increment1(one, proof);
}
```

The input is encrypted for Alice but sent by Bob, so `FHE.fromExternal` rejects it with `InvalidSigner`.
`vm.expectPartialRevert` matches the selector only: the address in `InvalidSigner` is recovered from the proof and
changes at each run.

## Expect an ACL failure

<!-- source: test/examples/TestTrivialPermissions.t.sol#missingPermission -->

```solidity
function test_failsWithoutAclPermission() public {
    vm.expectPartialRevert(IFHEVMExecutor.ACLNotAllowed.selector);
    vm.prank(carol);
    testTrivialPermissions.computeFheAdd();
}
```

`TestTrivialPermissions` stores `FHE.asEuint32(123)` in its constructor and never calls `FHE.allowThis`, so its
permission ended with the deployment transaction. When `computeFheAdd` calls `FHE.add` on the handle, the FHEVM executor
reverts with `ACLNotAllowed(handle, account)`, where `account` is the contract's address. The missing permission is the
contract's, so the sender does not matter. Import `IFHEVMExecutor` from `@fhevm/forge/interfaces/IFHEVMExecutor.sol`.

## Make SDK calls before you arm a cheatcode

`vm.prank` and `vm.expectRevert` apply to the next call only. SDK functions, such as `encryptUint32` and
`decryptPublic`, and your contract's getters make calls too. Call them first, then arm the cheatcode.

### With `vm.prank`

{% tabs %}
{% tab title="Do" %}
```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);
vm.prank(alice);
counter.increment(v, proof);
```
{% endtab %}
{% tab title="Avoid" %}
```solidity
vm.prank(alice);
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice);
counter.increment(v, proof); // reverts with InvalidSigner: the test sends it, not Alice
```
{% endtab %}
{% endtabs %}

In the avoided form, the encryption takes the prank.

### With `vm.expectRevert`

{% tabs %}
{% tab title="Do" %}
```solidity
euint32 count = counter.getCount();
vm.expectRevert();
this.decryptPublicExternally(count);
```
{% endtab %}
{% tab title="Avoid" %}
```solidity
vm.expectRevert();
this.decryptPublicExternally(counter.getCount());
```
{% endtab %}
{% endtabs %}

In the avoided form, `counter.getCount()` runs first and takes the cheatcode, so the test fails.

## Expect a revert from an SDK call

SDK functions are internal: calling one is not a call, and its first inner call succeeds, so `vm.expectRevert` fails.
Wrap the SDK call in an external function of the test and call it through `this`, so the whole decryption is one call.
[SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why.

{% tabs %}
{% tab title="Do" %}
```solidity
euint32 count = counter.getCount();
vm.expectRevert();
this.decryptPublicExternally(count);

function decryptPublicExternally(euint32 value) external returns (uint32) {
    return decryptPublic(value);
}
```
{% endtab %}
{% tab title="Avoid" %}
```solidity
euint32 count = counter.getCount();
vm.expectRevert();
decryptPublic(count);
```
{% endtab %}
{% endtabs %}

The same wrapper works for every SDK function that can revert, such as `decrypt`, `plaintextOf`, or `toEuint32`.

### Accessors

Accessors such as `Plaintexts`'s `uint32At` or `EncryptedInput`'s `externalEuint32At` make no call at all, so Forge
fails with `call didn't revert at a lower depth than cheatcode call depth`. Use the same wrapper, or allow internal
reverts for that one test:

```solidity
/// forge-config: default.allow_internal_expect_revert = true
function test_anIndexOutOfBoundsReverts() public {
    vm.expectRevert();
    clears.uint32At(5); // `clears` holds fewer than 6 values
}
```

This setting works only for accessors, not for SDK functions.

## Learn more

- [Reading an error](../../tutorial/reading-an-error.md): the two most common errors.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md)
- [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)
- [Troubleshooting](../../troubleshooting.md)
