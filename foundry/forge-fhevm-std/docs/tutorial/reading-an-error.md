---
title: Reading an error
description: The two errors that a new FHEVM test meets most often, the wrong sender and the wrong reader.
---

# Read an error

An encrypted input belongs to one account, and a decryption needs a permission. Each of these rules has an error.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write the test.

## The wrong sender: `InvalidSigner`

Encrypt an amount for Alice, then send the amount as Bob:

```solidity
(externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);
vm.prank(bob);
counter.increment(encryptedAmount, inputProof);
```

The test fails:

```text
[FAIL: InvalidSigner(0x443E536c22E919377c55E78Bf385c8964c0d1101)] test_incrementAsBob() (gas: ...)
```

`FHE.fromExternal` asks the `InputVerifier` contract to check the input proof. The coprocessors signed the proof for
the pair of Alice and `FHECounter`. With Bob as the sender, the verifier checks the signatures for Bob instead, and
recovers an address that is not a coprocessor. That address changes at each run: the error says that the proof does
not match the sender, not which account was expected.

**Fix:** encrypt the input for the account that sends the transaction, or send the transaction as that account, with
`vm.prank`.

## The wrong reader: `CleartextErrorUserNotAuthorizedForDecrypt`

Let Alice call `increment`, then decrypt `_count` as Bob:

```solidity
vm.prank(alice);
counter.increment(encryptedAmount, inputProof);
decrypt(counter.getCount(), address(counter), "bob");
```

The test fails:

```text
[FAIL: CleartextErrorUserNotAuthorizedForDecrypt(0xf852…0400, 0x1D96F2f6BeF1202E4Ce1Ff6Dad0c2CB002861d3e)] test_decryptAsBob() (gas: ...)
```

The first argument is the handle of `_count`, and the second one is the account of Bob. `FHECounter` called
`FHE.allow(_count, msg.sender)` with Alice as the sender, so only Alice may decrypt `_count`.

**Fix:** decrypt as an account that the contract allowed, or make the contract allow the reader.

## Test that an error happens

A test can expect each error with `vm.expectRevert`. Write `test/WrongSender.t.sol`:

<!-- source: test-consumer/esm/test/WrongSender.t.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHECounter} from "../src/FHECounter.sol";

contract WrongSenderTest is TestFhevm {
    FHECounter internal counter;
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        counter = new FHECounter();
    }

    function test_anInputOfAliceSentByBobReverts() public {
        (externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);

        // The input proof binds the input to Alice: `FHECounter` rejects the input when Bob sends the input.
        vm.prank(bob);
        vm.expectRevert();
        counter.increment(encryptedAmount, inputProof);
    }

    function test_bobCannotDecryptTheCountOfAlice() public {
        (externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);
        vm.prank(alice);
        counter.increment(encryptedAmount, inputProof);

        // `FHECounter` allowed Alice, not Bob: the decryption as Bob reverts.
        vm.expectRevert();
        this.decryptCountAs("bob");
    }

    /// External, so that `vm.expectRevert` applies to the whole decryption.
    function decryptCountAs(string memory walletLabel) external returns (uint32) {
        return decrypt(counter.getCount(), address(counter), walletLabel);
    }
}
```

`decrypt` makes several calls. `vm.expectRevert` applies to the next call only, so the second test moves the
decryption into an external function, `decryptCountAs`, and expects that one call to revert.

## Learn more

- [Troubleshooting](../troubleshooting.md): more symptoms, with the cause and the fix.
- [Test permissions and reverts](../guides/testing/test-permissions-and-reverts.md): assert on ACL failures and custom
  errors.
- [Where tests run](../guides/where-tests-run/fork-a-public-chain.md): run the same tests on a fork of Sepolia.
