// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {Vault} from "../../encrypt/Vault.sol";

/// @notice The example of the guide "Write a test contract with TestFhevm": quoted from its region.
// [!region testContract]
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

contract VaultTest is TestFhevm {
    Vault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new Vault();
        alice = makeAddr("alice");
    }

    function test_storeAnEncryptedValue() public {
        (externalEuint32 handle, bytes memory proof) = encryptUint32(uint32(42), address(vault), alice);

        vm.prank(alice);
        vault.setEUint32(handle, proof);

        assertEq(decryptPublic(vault.eUint32()), uint32(42));
    }
}
// [!endregion testContract]
