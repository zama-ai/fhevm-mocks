// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint32, eaddress, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput, Plaintexts} from "../../../pkg/src/TestFhevm.sol";
import {PublicVault} from "../contracts/PublicVault.sol";

/// @notice The examples of the `decryptPublic` reference pages: quoted from their regions. The vault makes three
///         values publicly decryptable, and keeps a fourth one secret.
contract DecryptPublicExample is TestFhevm {
    PublicVault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new PublicVault();
        alice = makeAddr("alice");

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

    // [!region one]
    function test_decryptOnePublicValue() public {
        // No reader and no permit: the vault made the value publicly decryptable.
        uint32 clear = decryptPublic(vault.eUint32());

        assertEq(clear, 70_000);
        assertEq(decryptPublic(vault.eAddress()), alice);
    }

    // [!endregion one]

    // [!region array]
    function test_decryptSeveralPublicValuesAtOnce() public {
        bytes32[] memory values = new bytes32[](2);
        values[0] = euint8.unwrap(vault.eUint8());
        values[1] = euint32.unwrap(vault.eUint32());

        Plaintexts memory clears = decryptPublic(values);

        assertEq(clears.uint8At(0), 255);
        assertEq(clears.uint32At(1), 70_000);
    }

    // [!endregion array]

    // [!region positional]
    function test_decryptTwoToFivePublicValues() public {
        Plaintexts memory clears = decryptPublic(euint8.unwrap(vault.eUint8()), euint32.unwrap(vault.eUint32()));

        // Read a cleartext by position, or by the encrypted value.
        assertEq(clears.uint8At(0), 255);
        assertEq(clears.plaintext(vault.eUint32()), 70_000);
    }

    // [!endregion positional]

    // [!region abiEncoded]
    function test_decryptAnAbiEncodedList() public {
        Plaintexts memory clears = decryptPublic(abi.encode(vault.eUint8(), vault.eAddress()));

        assertEq(clears.plaintext(vault.eUint8()), 255);
        assertEq(clears.plaintext(vault.eAddress()), alice);
    }

    // [!endregion abiEncoded]

    // [!region checkSignatures]
    function test_checkAPublicDecryptionInTheDapp() public {
        bytes32[] memory values = new bytes32[](2);
        values[0] = euint8.unwrap(vault.eUint8());
        values[1] = euint32.unwrap(vault.eUint32());

        (Plaintexts memory clears, bytes memory decryptionProof) = decryptPublicWithSignatures(values);
        assertEq(clears.uint8At(0), 255);
        assertEq(clears.uint32At(1), 70_000);

        // The three arguments of FHE.checkSignatures, as the dApp receives them.
        vault.verify(clears.handles(), clears.abiEncoded(), decryptionProof);
    }

    // [!endregion checkSignatures]

    function test_checkOnePublicValueInTheDapp() public {
        (uint32 clear, bytes memory decryptionProof) = decryptPublicWithSignatures(vault.eUint32());

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint32.unwrap(vault.eUint32());
        vault.verify(handles, abi.encode(clear), decryptionProof);
        assertEq(clear, 70_000);
    }

    /// The proof binds the values: the dApp rejects a value that was not decrypted.
    function test_theDappRejectsAnotherValue() public {
        (uint32 clear, bytes memory decryptionProof) = decryptPublicWithSignatures(vault.eUint32());

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint32.unwrap(vault.eUint32());
        vm.expectRevert();
        vault.verify(handles, abi.encode(clear + 1), decryptionProof);
    }

    /// A value that was never made publicly decryptable cannot be decrypted publicly.
    function test_aValueNotMadePubliclyDecryptableReverts() public {
        vm.expectRevert();
        this.decryptSecret();
    }

    function decryptSecret() external returns (uint32) {
        return decryptPublic(vault.secret());
    }

    /// The call is not metered: the call adds no gas to the test.
    function test_isNotMetered() public {
        euint32 value = vault.eUint32();
        uint256 before = gasleft();
        decryptPublic(value);
        assertLt(before - gasleft(), 50_000);
    }
}
