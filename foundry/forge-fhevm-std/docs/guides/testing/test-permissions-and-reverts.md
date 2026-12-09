---
title: Test permissions and reverts
description: Assert input and ACL failures with vm.expectRevert, and keep SDK calls out of a pranked or expected call.
---

# Test permissions and reverts

An FHEVM contract reverts with a custom error when an input belongs to another account, or when the contract uses a
handle it has no permission on. Assert these errors with the `vm.expectRevert` cheatcodes of forge-std, and make every
SDK call before you arm a cheatcode.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

## Expect an error of the input verifier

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

An encrypted input belongs to the account it was encrypted for. Here the input is encrypted for Alice, but Bob sends
the input, so `FHE.fromExternal` rejects the input with `InvalidSigner`.

`vm.expectPartialRevert` matches the selector of the error and ignores its arguments. Use it here: the address in
`InvalidSigner` is recovered from the proof and changes at each run.

```sh
forge test --match-path test/examples/FHECounterOnBehalf.t.sol --match-test '^test_bobCannotUseAlicesInput\('
```

## Expect an ACL failure

<!-- source: test/examples/TestTrivialPermissions.t.sol#missingPermission -->

```solidity
function test_failsWithoutAclPermission() public {
    vm.expectPartialRevert(IFHEVMExecutor.ACLNotAllowed.selector);
    vm.prank(carol);
    testTrivialPermissions.computeFheAdd();
}
```

A contract needs a permission on a handle to compute on the handle. `TestTrivialPermissions` stores `FHE.asEuint32(123)`
in its constructor and never calls `FHE.allowThis`, so the permission ended with the deployment transaction.
`computeFheAdd` then calls `FHE.add` on the handle, and the FHEVM executor reverts with
`ACLNotAllowed(handle, account)`, where `account` is the address of `TestTrivialPermissions`. `IFHEVMExecutor`
declares the error: import it from `@fhevm/forge/interfaces/IFHEVMExecutor.sol`.

The sender does not change the result: the permission that is missing belongs to the contract, not to Carol.

```sh
forge test --match-path test/examples/TestTrivialPermissions.t.sol --match-test '^test_failsWithoutAclPermission\('
```

## Make SDK calls before you arm a cheatcode

`vm.prank` and `vm.expectRevert` apply to the next call only. The SDK functions, such as `encryptUint32` and
`decryptPublic`, and the getters of your contract make calls too. Call them first, then arm the cheatcode.

### With `vm.prank`

❌ Not OK:

```solidity
vm.prank(alice);
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // the encryption takes the prank
counter.increment(v, proof); // sent by the test, not by Alice: reverts with InvalidSigner
```

✅ OK:

```solidity
(externalEuint32 v, bytes memory proof) = encryptUint32(5, address(counter), alice); // encrypt first
vm.prank(alice); // then arm the prank
counter.increment(v, proof); // sent by Alice
```

### With `vm.expectRevert`

❌ Not OK:

```solidity
vm.expectRevert();
this.decryptPublicExternally(counter.getCount()); // counter.getCount() runs first and takes the cheatcode: the test fails
```

✅ OK:

```solidity
euint32 count = counter.getCount(); // read the handle first
vm.expectRevert(); // then arm the cheatcode
this.decryptPublicExternally(count); // the call that reverts
```

## Expect a revert from an SDK call

The SDK functions, such as `decryptPublic`, are internal: calling one is not a call. The function runs in the test and
makes several calls of its own. `vm.expectRevert` catches only the next call, and the first call of the SDK function
succeeds, so the test fails. Wrap the SDK call in an external function of the test, and call that function through
`this`: the whole decryption is then one call.

❌ Not OK:

```solidity
euint32 count = counter.getCount();
vm.expectRevert();
decryptPublic(count); // not a call: the first call inside the decryption succeeds, and the test fails
```

✅ OK:

```solidity
euint32 count = counter.getCount();
vm.expectRevert();
this.decryptPublicExternally(count); // one call: the revert of the decryption is the revert of this call

function decryptPublicExternally(euint32 value) external returns (uint32) {
    return decryptPublic(value);
}
```

The same wrapper works for every SDK function that can revert, as `decrypt`, `plaintextOf` or `toEuint32`.

## Learn more

- [Reading an error](../../tutorial/reading-an-error.md): the two errors that a new test meets most often.
- [Handles, inputs and the ACL](../../concepts/handles-inputs-and-the-acl.md): who may use a handle, and for how long.
- [Access control list](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl), in the protocol docs.
- [Troubleshooting](../../troubleshooting.md): more symptoms, with the cause and the fix.
