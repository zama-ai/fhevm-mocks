// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput, Plaintexts} from "../../../pkg/src/TestFhevm.sol";
import {UserVault} from "../../decryptUser/UserVault.sol";

/// @notice The examples of the `Plaintexts` reference pages: quoted from their regions. The vault holds one
///         value of each type, that only `alice` may read.
contract PlaintextsExample is TestFhevm {
    UserVault internal vault;
    address internal alice;
    uint256 internal aliceKey;

    function setUp() public override {
        super.setUp();
        vault = new UserVault();
        (alice, aliceKey) = makeAddrAndKey("alice");

        TypedValuesInput memory a = _encryptFour();
        vm.startPrank(alice);
        vault.setEBool(a.first.externalEboolAt(0), a.first.inputProof(), alice);
        vault.setEUint8(a.first.externalEuint8At(1), a.first.inputProof(), alice);
        vault.setEUint16(a.first.externalEuint16At(2), a.first.inputProof(), alice);
        vault.setEUint32(a.first.externalEuint32At(3), a.first.inputProof(), alice);
        vault.setEUint64(a.second.externalEuint64At(0), a.second.inputProof(), alice);
        vault.setEUint128(a.second.externalEuint128At(1), a.second.inputProof(), alice);
        vault.setEUint256(a.second.externalEuint256At(2), a.second.inputProof(), alice);
        vault.setEAddress(a.second.externalEaddressAt(3), a.second.inputProof(), alice);
        vm.stopPrank();
    }

    struct TypedValuesInput {
        EncryptedInput first;
        EncryptedInput second;
    }

    function _encryptFour() private returns (TypedValuesInput memory a) {
        a.first = encryptValues(tvBool(true), tvUint8(8), tvUint16(16), tvUint32(32), address(vault), alice);
        a.second = encryptValues(tvUint64(64), tvUint128(128), tvUint256(256), tvAddress(alice), address(vault), alice);
    }

    // [!region byIndex]
    function test_readEachValueByItsIndex() public {
        bytes memory values = abi.encode(
            vault.eBool(),
            vault.eUint8(),
            vault.eUint16(),
            vault.eUint32(),
            vault.eUint64(),
            vault.eUint128(),
            vault.eUint256(),
            vault.eAddress()
        );
        Plaintexts memory clears = decrypt(values, address(vault), aliceKey);

        // The accessor of each value's type, at the index it was given.
        assertTrue(clears.boolAt(0));
        assertEq(clears.uint8At(1), 8);
        assertEq(clears.uint16At(2), 16);
        assertEq(clears.uint32At(3), 32);
        assertEq(clears.uint64At(4), 64);
        assertEq(clears.uint128At(5), 128);
        assertEq(clears.uint256At(6), 256);
        assertEq(clears.addressAt(7), alice);
    }

    // [!endregion byIndex]

    // [!region byValue]
    function test_readEachValueByTheEncryptedValue() public {
        bytes memory values = abi.encode(
            vault.eBool(),
            vault.eUint8(),
            vault.eUint16(),
            vault.eUint32(),
            vault.eUint64(),
            vault.eUint128(),
            vault.eUint256(),
            vault.eAddress()
        );
        Plaintexts memory clears = decrypt(values, address(vault), aliceKey);

        // No index to track: ask for the clear value of an encrypted value of the list.
        assertTrue(clears.plaintext(vault.eBool()));
        assertEq(clears.plaintext(vault.eUint32()), 32);
        assertEq(clears.plaintext(vault.eAddress()), alice);
    }

    // [!endregion byValue]

    // [!region inspect]
    function test_inspectTheList() public {
        Plaintexts memory clears = decrypt(abi.encode(vault.eUint8(), vault.eAddress()), address(vault), aliceKey);

        assertEq(clears.length(), 2);
        assertEq(clears.typeNameAt(0), "euint8");
        assertEq(clears.typeNameAt(1), "eaddress");
    }

    // [!endregion inspect]

    // [!region raw]
    function test_readTheRawLists() public {
        Plaintexts memory clears = decrypt(abi.encode(vault.eUint8(), vault.eUint32()), address(vault), aliceKey);

        // The encrypted values, in order, and their clear values, abi-encoded.
        bytes32[] memory values = clears.handles();
        assertEq(values[0], euint8.unwrap(vault.eUint8()));
        (uint8 a, uint32 b) = abi.decode(clears.abiEncoded(), (uint8, uint32));
        assertEq(a, 8);
        assertEq(b, 32);
    }
    // [!endregion raw]
}
