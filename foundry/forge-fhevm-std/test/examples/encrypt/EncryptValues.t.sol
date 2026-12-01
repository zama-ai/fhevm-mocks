// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm, EncryptedInput, TypedValue} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The example of the `encryptValues` reference page: quoted from its `example` region.
contract EncryptValuesExample is TestFhevm {
    // [!region example]
    function test_encryptValues() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // Two values, one input: one proof covers both handles.
        EncryptedInput memory input = encryptValues(tvUint32(7), tvUint64(9), address(vault), alice);

        vm.startPrank(alice);
        vault.setEUint32(input.externalEuint32At(0), input.inputProof());
        vault.setEUint64(input.externalEuint64At(1), input.inputProof());
        vm.stopPrank();

        assertEq(decryptPublic(vault.eUint32()), 7);
        assertEq(decryptPublic(vault.eUint64()), 9);
    }

    // [!endregion example]

    // [!region array]
    function test_encryptValuesFromAnArray() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // More than five values, or a number known only at run time: pass an array.
        TypedValue[] memory values = new TypedValue[](2);
        values[0] = tvBool(true);
        values[1] = tvAddress(address(0xA11CE));
        EncryptedInput memory input = encryptValues(values, address(vault), alice);

        vm.startPrank(alice);
        vault.setEBool(input.externalEboolAt(0), input.inputProof());
        vault.setEAddress(input.externalEaddressAt(1), input.inputProof());
        vm.stopPrank();

        assertTrue(decryptPublic(vault.eBool()));
        assertEq(decryptPublic(vault.eAddress()), address(0xA11CE));
    }

    // [!endregion array]

    // [!region abiPairs]
    function test_encryptValuesFromAbiPairs() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // The same input from abi.encode(type, value, type, value, ...), each type an FHE type id:
        // 4 for euint32, 5 for euint64.
        EncryptedInput memory input =
            encryptValues(abi.encode(uint8(4), uint256(7), uint8(5), uint256(9)), address(vault), alice);

        vm.startPrank(alice);
        vault.setEUint32(input.externalEuint32At(0), input.inputProof());
        vault.setEUint64(input.externalEuint64At(1), input.inputProof());
        vm.stopPrank();

        assertEq(decryptPublic(vault.eUint32()), 7);
        assertEq(decryptPublic(vault.eUint64()), 9);
    }
    // [!endregion abiPairs]
}
