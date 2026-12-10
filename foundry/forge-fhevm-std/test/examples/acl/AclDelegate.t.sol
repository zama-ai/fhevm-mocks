// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IACL} from "../../../pkg/src/interfaces/IACL.sol";
import {AclVault} from "../contracts/AclVault.sol";

/// @notice The examples of `IACL.delegateForUserDecryption`: an account lets another one decrypt, through one
///         contract, what it may decrypt itself. `vault` holds a value of `alice`.
contract AclDelegateExample is TestFhevm {
    AclVault internal vault;
    IACL internal acl;
    address internal alice;
    address internal bob;

    function setUp() public override {
        super.setUp();
        vault = new AclVault();
        acl = IACL(fhevm.protocol().acl);
        alice = makeAddr("alice");
        bob = makeAddr("bob");
        (externalEuint32 v, bytes memory proof) = encryptUint32(42, address(vault), alice);
        vm.prank(alice);
        vault.store(v, proof, alice);
    }

    // [!region delegateForUserDecryption]
    function test_aliceDelegatesToBobForOneDay() public {
        uint64 expirationDate = uint64(block.timestamp + 1 days);

        // Alice calls the ACL herself: the delegation is hers, for the values she may read through the vault.
        vm.prank(alice);
        acl.delegateForUserDecryption(bob, address(vault), expirationDate);

        assertEq(acl.getUserDecryptionDelegationExpirationDate(alice, bob, address(vault)), expirationDate);
    }

    // [!endregion delegateForUserDecryption]

    // [!region delegateRefused]
    function test_anAccountCannotDelegateToItself() public {
        uint64 expirationDate = uint64(block.timestamp + 1 days);

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IACL.SenderCannotBeDelegate.selector, alice));
        acl.delegateForUserDecryption(alice, address(vault), expirationDate);
    }

    // [!endregion delegateRefused]
}
