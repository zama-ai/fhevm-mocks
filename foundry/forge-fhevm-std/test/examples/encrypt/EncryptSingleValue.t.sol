// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {
    externalEuint8,
    externalEuint16,
    externalEuint32,
    externalEuint64,
    externalEuint128,
    externalEuint256,
    externalEaddress
} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The examples of the encryptUint8 ... encryptAddress reference pages: one region each.
contract EncryptSingleValueExamples is TestFhevm {
    // [!region encryptUint8]
    function test_encryptUint8() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint8 handle, bytes memory proof) = encryptUint8(uint8(42), address(vault), alice);

        vm.prank(alice);
        vault.setEUint8(handle, proof);

        assertEq(decryptPublic(vault.eUint8()), uint8(42));
    }

    // [!endregion encryptUint8]

    // [!region encryptUint16]
    function test_encryptUint16() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint16 handle, bytes memory proof) = encryptUint16(uint16(4242), address(vault), alice);

        vm.prank(alice);
        vault.setEUint16(handle, proof);

        assertEq(decryptPublic(vault.eUint16()), uint16(4242));
    }

    // [!endregion encryptUint16]

    // [!region encryptUint32]
    function test_encryptUint32() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint32 handle, bytes memory proof) = encryptUint32(uint32(424242), address(vault), alice);

        vm.prank(alice);
        vault.setEUint32(handle, proof);

        assertEq(decryptPublic(vault.eUint32()), uint32(424242));
    }

    // [!endregion encryptUint32]

    // [!region encryptUint64]
    function test_encryptUint64() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint64 handle, bytes memory proof) = encryptUint64(uint64(42424242424), address(vault), alice);

        vm.prank(alice);
        vault.setEUint64(handle, proof);

        assertEq(decryptPublic(vault.eUint64()), uint64(42424242424));
    }

    // [!endregion encryptUint64]

    // [!region encryptUint128]
    function test_encryptUint128() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint128 handle, bytes memory proof) =
            encryptUint128(uint128(4242424242424242424242), address(vault), alice);

        vm.prank(alice);
        vault.setEUint128(handle, proof);

        assertEq(decryptPublic(vault.eUint128()), uint128(4242424242424242424242));
    }

    // [!endregion encryptUint128]

    // [!region encryptUint256]
    function test_encryptUint256() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEuint256 handle, bytes memory proof) = encryptUint256(2 ** 200, address(vault), alice);

        vm.prank(alice);
        vault.setEUint256(handle, proof);

        assertEq(decryptPublic(vault.eUint256()), 2 ** 200);
    }

    // [!endregion encryptUint256]

    // [!region encryptAddress]
    function test_encryptAddress() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        (externalEaddress handle, bytes memory proof) = encryptAddress(address(0xA11CE), address(vault), alice);

        vm.prank(alice);
        vault.setEAddress(handle, proof);

        assertEq(decryptPublic(vault.eAddress()), address(0xA11CE));
    }
    // [!endregion encryptAddress]
}
