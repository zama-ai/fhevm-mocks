// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEbool, externalEuint32, externalEaddress} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The examples of the `EncryptedInput` reference pages: quoted from their regions.
contract EncryptedInputExample is TestFhevm {
    // [!region uintAccessors]
    function test_readEachValueWithTheAccessorOfItsType() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        EncryptedInput memory input =
            encryptValues(tvUint8(8), tvUint16(16), tvUint128(128), tvUint256(256), address(vault), alice);

        vm.startPrank(alice);
        vault.setEUint8(input.externalEuint8At(0), input.inputProof());
        vault.setEUint16(input.externalEuint16At(1), input.inputProof());
        vault.setEUint128(input.externalEuint128At(2), input.inputProof());
        vault.setEUint256(input.externalEuint256At(3), input.inputProof());
        vm.stopPrank();

        assertEq(decryptPublic(vault.eUint8()), 8);
        assertEq(decryptPublic(vault.eUint16()), 16);
        assertEq(decryptPublic(vault.eUint128()), 128);
        assertEq(decryptPublic(vault.eUint256()), 256);
    }

    // [!endregion uintAccessors]

    // [!region inspect]
    function test_inspectTheValues() public {
        EncryptedInput memory input = encryptValues(tvUint32(7), tvBool(true), address(1), makeAddr("alice"));

        assertEq(input.length(), 2);
        assertEq(input.typeNameAt(0), "euint32");
        assertEq(input.typeNameAt(1), "ebool");
    }

    // [!endregion inspect]

    // [!region origin]
    function test_theInputIsForThisChain() public {
        EncryptedInput memory input = encryptValues(tvUint32(7), address(1), makeAddr("alice"));

        assertEq(input.chainId(), block.chainid);
        assertEq(input.version(), 0);
    }

    // [!endregion origin]

    // [!region getters]
    function test_readEveryPartOfAnInput() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        EncryptedInput memory input =
            encryptValues(tvUint32(7), tvBool(true), tvAddress(address(0xA11CE)), address(vault), alice);

        // The list: how many values, and the type of each, in the order given.
        assertEq(input.length(), 3);
        assertEq(input.typeNameAt(0), "euint32");
        assertEq(input.typeNameAt(1), "ebool");
        assertEq(input.typeNameAt(2), "eaddress");

        // Each value, read with the accessor of its type, and the one proof for all of them.
        externalEuint32 amount = input.externalEuint32At(0);
        externalEbool flag = input.externalEboolAt(1);
        externalEaddress owner = input.externalEaddressAt(2);
        bytes memory proof = input.inputProof();

        vm.startPrank(alice);
        vault.setEUint32(amount, proof);
        vault.setEBool(flag, proof);
        vault.setEAddress(owner, proof);
        vm.stopPrank();

        // Where and how the values were encrypted.
        assertEq(input.chainId(), block.chainid);
        assertEq(input.version(), 0);
        assertEq(input.abiEncoded().length, 32 * input.length());
    }

    // [!endregion getters]

    // [!region abiEncoded]
    function test_theValuesPackedBackToBack() public {
        EncryptedInput memory input = encryptValues(tvUint32(7), tvUint32(9), address(1), makeAddr("alice"));

        bytes memory packed = input.abiEncoded();

        assertEq(packed.length, 32 * input.length());
        assertEq(abi.decode(packed, (bytes32)), externalEuint32.unwrap(input.externalEuint32At(0)));
    }
    // [!endregion abiEncoded]
}
