// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IACL} from "../../../pkg/src/interfaces/IACL.sol";
import {AclVault} from "../contracts/AclVault.sol";

/// @notice The examples of the view functions of `IACL`: quoted from their regions. `vault` holds a value of `alice`.
///         The ACL is the one of the current stack, `fhevm.protocol().acl`: in memory or on a fork alike.
contract AclViewsExample is TestFhevm {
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

    // [!region persistAllowed]
    function test_whoKeepsAPermission() public view {
        bytes32 handle = euint32.unwrap(vault.value());

        assertTrue(acl.persistAllowed(handle, alice), "alice keeps her permission");
        assertTrue(acl.persistAllowed(handle, address(vault)), "so does the vault");
        assertFalse(acl.persistAllowed(handle, bob), "bob has none");
    }

    // [!endregion persistAllowed]

    // [!region isAllowed]
    function test_aPermissionForThisTransactionOnly() public {
        bytes32 handle = euint32.unwrap(vault.value());

        vault.allowForThisTransaction(bob);

        // A forge test is one transaction, so the transient permission still holds here.
        assertTrue(acl.isAllowed(handle, bob), "bob is allowed for this transaction");
        assertFalse(acl.persistAllowed(handle, bob), "but keeps nothing after it");
    }

    // [!endregion isAllowed]

    // [!region isAllowedForDecryption]
    function test_aDisclosedValueIsPubliclyDecryptable() public {
        bytes32 handle = euint32.unwrap(vault.value());
        assertFalse(acl.isAllowedForDecryption(handle), "not public yet");

        vault.disclose();

        assertTrue(acl.isAllowedForDecryption(handle), "public after the disclosure");
    }

    // [!endregion isAllowedForDecryption]

    // [!region getUserDecryptionDelegationExpirationDate]
    function test_theExpirationDateOfADelegation() public {
        AclVault other = new AclVault();
        uint64 expirationDate = uint64(block.timestamp + 1 days);

        vault.delegate(bob, address(other), expirationDate);

        assertEq(acl.getUserDecryptionDelegationExpirationDate(address(vault), bob, address(other)), expirationDate);
        assertEq(acl.getUserDecryptionDelegationExpirationDate(address(vault), alice, address(other)), 0, "none");
    }

    // [!endregion getUserDecryptionDelegationExpirationDate]
}
