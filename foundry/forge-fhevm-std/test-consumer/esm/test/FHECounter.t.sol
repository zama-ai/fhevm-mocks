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
