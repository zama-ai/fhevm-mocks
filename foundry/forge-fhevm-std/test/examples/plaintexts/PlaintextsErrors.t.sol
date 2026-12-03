// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput, Plaintexts} from "../../../pkg/src/TestFhevm.sol";
import {LibPlaintexts} from "../../../pkg/src/LibPlaintexts.sol";
import {PublicVault} from "../contracts/PublicVault.sol";

/// @notice The examples of the errors of `Plaintexts`: quoted from their regions. The vault makes an `euint8` and an
///         `euint32` publicly decryptable, and keeps a third value secret. An accessor runs inside the test, so each
///         test lets `vm.expectRevert` catch an internal revert, with the `allow_internal_expect_revert` setting.
contract PlaintextsErrorsExample is TestFhevm {
    PublicVault internal vault;

    function setUp() public override {
        super.setUp();
        vault = new PublicVault();
        address alice = makeAddr("alice");

        EncryptedInput memory input =
            encryptValues(tvUint8(255), tvUint32(70_000), tvAddress(alice), address(vault), alice);
        vm.prank(alice);
        vault.store(
            input.externalEuint8At(0), input.externalEuint32At(1), input.externalEaddressAt(2), input.inputProof()
        );

        (externalEuint32 secret, bytes memory proof) = encryptUint32(42, address(vault), alice);
        vm.prank(alice);
        vault.storeSecret(secret, proof);
    }

    // [!region indexOutOfBounds]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_readPastTheLastCleartext() public {
        Plaintexts memory clears = decryptPublic(euint8.unwrap(vault.eUint8()), euint32.unwrap(vault.eUint32()));

        // The list holds 2 cleartexts, at index 0 and 1.
        vm.expectRevert(abi.encodeWithSelector(LibPlaintexts.IndexOutOfBounds.selector, 2, 2));
        clears.uint32At(2);
    }

    // [!endregion indexOutOfBounds]

    // [!region typeMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_readACleartextWithTheWrongAccessor() public {
        Plaintexts memory clears = decryptPublic(euint8.unwrap(vault.eUint8()), euint32.unwrap(vault.eUint32()));

        // Cleartext 0 is the euint8: the test reads it with the wrong accessor.
        // The euint8 has the type id 2; uint32At reads an euint32, type id 4.
        vm.expectRevert(abi.encodeWithSelector(LibPlaintexts.TypeMismatch.selector, 0, 4, 2));
        clears.uint32At(0);
    }

    // [!endregion typeMismatch]

    // [!region handleNotFound]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_readAValueTheListDoesNotHold() public {
        Plaintexts memory clears = decryptPublic(euint8.unwrap(vault.eUint8()), euint32.unwrap(vault.eUint32()));

        // vault.secret() was not decrypted with the other two values.
        euint32 secret = vault.secret();
        vm.expectRevert(abi.encodeWithSelector(LibPlaintexts.HandleNotFound.selector, euint32.unwrap(secret)));
        clears.plaintext(secret);
    }

    // [!endregion handleNotFound]

    // [!region lengthMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_aListWrittenByHandIsRefused() public {
        Plaintexts memory clears = decryptPublic(euint8.unwrap(vault.eUint8()), euint32.unwrap(vault.eUint32()));

        // A list that decrypt did not build: 2 values, but 1 cleartext. Never write the fields of a Plaintexts.
        Plaintexts memory broken = Plaintexts({_h: clears.handles(), _p: new uint256[](1)});
        vm.expectRevert(abi.encodeWithSelector(LibPlaintexts.LengthMismatch.selector, 2, 1));
        broken.uint32At(1);
    }

    // [!endregion lengthMismatch]
}
