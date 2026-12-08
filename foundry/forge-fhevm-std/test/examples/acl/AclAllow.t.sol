// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IACL} from "../../../pkg/src/interfaces/IACL.sol";
import {AclVault} from "../contracts/AclVault.sol";

/// @notice The examples of `IACL.allow`: an account that holds a permission on a handle shares it, the way a holder
///         lets an operator spend their balance. `vault` holds a value of `alice`.
contract AclAllowExample is TestFhevm {
    AclVault internal vault;
    IACL internal acl;
    address internal alice;
    address internal operator;

    function setUp() public override {
        super.setUp();
        vault = new AclVault();
        acl = IACL(fhevm.protocol().acl);
        alice = makeAddr("alice");
        operator = makeAddr("operator");
        (externalEuint32 v, bytes memory proof) = encryptUint32(42, address(vault), alice);
        vm.prank(alice);
        vault.store(v, proof, alice);
    }

    // [!region allow]
    function test_theHolderSharesHerValue() public {
        bytes32 handle = euint32.unwrap(vault.value());

        // Alice holds a permission on the value, so she calls the ACL herself.
        vm.prank(alice);
        acl.allow(handle, operator);

        assertTrue(acl.persistAllowed(handle, operator), "the operator now holds a permission");
    }

    // [!endregion allow]

    // [!region allowRefused]
    function test_anAccountWithoutAPermissionCannotShare() public {
        bytes32 handle = euint32.unwrap(vault.value());

        // The operator holds no permission on the value: the ACL refuses.
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(IACL.SenderNotAllowed.selector, operator));
        acl.allow(handle, operator);
    }

    // [!endregion allowRefused]
}
