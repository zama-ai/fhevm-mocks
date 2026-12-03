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
