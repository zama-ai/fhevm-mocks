// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The examples of the tvBool ... tvAddress reference pages: one region each.
contract TypedValueExamples is TestFhevm {
    // [!region tvBool]
    function test_tvBool() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvBool tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvBool(true), address(vault), alice);

        vm.prank(alice);
        vault.setEBool(input.externalEboolAt(0), input.inputProof());

        assertTrue(decryptPublic(vault.eBool()));
    }

    // [!endregion tvBool]

    // [!region tvUint8]
    function test_tvUint8() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint8 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint8(uint8(42)), address(vault), alice);

        vm.prank(alice);
        vault.setEUint8(input.externalEuint8At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint8()), uint8(42));
    }

    // [!endregion tvUint8]

    // [!region tvUint16]
    function test_tvUint16() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint16 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint16(uint16(4242)), address(vault), alice);

        vm.prank(alice);
        vault.setEUint16(input.externalEuint16At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint16()), uint16(4242));
    }

    // [!endregion tvUint16]

    // [!region tvUint32]
    function test_tvUint32() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint32 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint32(uint32(424242)), address(vault), alice);

        vm.prank(alice);
        vault.setEUint32(input.externalEuint32At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint32()), uint32(424242));
    }

    // [!endregion tvUint32]

    // [!region tvUint64]
    function test_tvUint64() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint64 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint64(uint64(42424242424)), address(vault), alice);

        vm.prank(alice);
        vault.setEUint64(input.externalEuint64At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint64()), uint64(42424242424));
    }

    // [!endregion tvUint64]

    // [!region tvUint128]
    function test_tvUint128() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint128 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint128(uint128(4242424242424242424242)), address(vault), alice);

        vm.prank(alice);
        vault.setEUint128(input.externalEuint128At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint128()), uint128(4242424242424242424242));
    }

    // [!endregion tvUint128]

    // [!region tvUint256]
    function test_tvUint256() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvUint256 tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvUint256(2 ** 200), address(vault), alice);

        vm.prank(alice);
        vault.setEUint256(input.externalEuint256At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint256()), 2 ** 200);
    }

    // [!endregion tvUint256]

    // [!region tvAddress]
    function test_tvAddress() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // tvAddress tags the value with its encrypted type; encryptValues encrypts it.
        EncryptedInput memory input = encryptValues(tvAddress(address(0xA11CE)), address(vault), alice);

        vm.prank(alice);
        vault.setEAddress(input.externalEaddressAt(0), input.inputProof());

        assertEq(decryptPublic(vault.eAddress()), address(0xA11CE));
    }
    // [!endregion tvAddress]
}
