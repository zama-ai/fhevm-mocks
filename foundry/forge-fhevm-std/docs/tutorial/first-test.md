---
title: First test
description: Encrypt an input, call FHECounter as the right account, and decrypt _count.
---

# Write the first test

The test encrypts an amount, sends it to `FHECounter`, and decrypts `_count`.

## The test

Write `test/FHECounter.t.sol`:

<!-- source: test-consumer/esm/test/FHECounter.t.sol -->

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHECounter} from "../src/FHECounter.sol";

contract FHECounterTest is TestFhevm {
    FHECounter internal counter;
    address internal alice = makeAddr("alice");

    function setUp() public override {
        super.setUp();
        counter = new FHECounter();
    }

    function test_countStartsUninitialized() public view {
        // No value was ever stored: the handle is zero.
        assertEq(euint32.unwrap(counter.getCount()), bytes32(0));
    }

    function test_increment() public {
        // Encrypt 5 for `counter`, as Alice: the encrypted amount and its proof.
        (externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);

        // Send the transaction as Alice, the account the input was encrypted for.
        vm.prank(alice);
        counter.increment(encryptedAmount, inputProof);

        // Decrypt `_count` as Alice: `FHECounter` allowed her to read `_count`.
        uint32 count = decrypt(counter.getCount(), address(counter), "alice");
        assertEq(count, 5);
    }

    function test_decrement() public {
        (externalEuint32 five, bytes memory proofOfFive) = encryptUint32(5, address(counter), alice);
        vm.prank(alice);
        counter.increment(five, proofOfFive);

        (externalEuint32 two, bytes memory proofOfTwo) = encryptUint32(2, address(counter), alice);
        vm.prank(alice);
        counter.decrement(two, proofOfTwo);

        assertEq(decrypt(counter.getCount(), address(counter), "alice"), 3);
    }
}
```

## Notes

- `TestFhevm`'s constructor deploys the cleartext FHEVM stack. Keep the `super.setUp()` call when you override
  `setUp`.
- `test_countStartsUninitialized` compares handles with `euint32.unwrap`: before the first `increment`, `_count` is
  the zero handle, and there is no value to decrypt.
- `decrypt` returns a typed value: `uint32` for an `euint32`. `"alice"` is the wallet label that `makeAddr("alice")`
  uses.
- [Reading an error](reading-an-error.md) shows what fails without `vm.prank(alice)`.

## Run the test

```sh
forge test --match-path test/FHECounter.t.sol
```

You see:

```text
Ran 3 tests for test/FHECounter.t.sol:FHECounterTest
[PASS] test_countStartsUninitialized() (gas: ...)
[PASS] test_decrement() (gas: ...)
[PASS] test_increment() (gas: ...)
Suite result: ok. 3 passed; 0 failed; 0 skipped
```

## Learn more

- [Encryption](../../reference/encrypt/) and [User decryption](../../reference/decrypt/): every form of
  `encryptUint32` and `decrypt`, such as with a private key or a signed permit.

## Next

[Public decryption](public-decryption.md): make `_count` public.
