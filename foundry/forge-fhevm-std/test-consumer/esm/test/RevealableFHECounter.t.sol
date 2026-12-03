// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {RevealableFHECounter} from "../src/RevealableFHECounter.sol";

contract RevealableFHECounterTest is TestFhevm {
    RevealableFHECounter internal counter;
    address internal alice = makeAddr("alice");

    function setUp() public override {
        super.setUp();
        counter = new RevealableFHECounter();
        (externalEuint32 encryptedAmount, bytes memory inputProof) = encryptUint32(5, address(counter), alice);
        vm.prank(alice);
        counter.increment(encryptedAmount, inputProof);
    }

    function test_anyoneReadsTheRevealedCount() public {
        counter.revealCount();

        // No account and no permit: `_count` is public now.
        assertEq(decryptPublic(counter.getCount()), 5);
    }
}
