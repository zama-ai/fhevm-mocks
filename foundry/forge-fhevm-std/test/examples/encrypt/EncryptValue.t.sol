// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The example of the `encryptValue` reference page: quoted from its `example` region.
contract EncryptValueExample is TestFhevm {
    // [!region example]
    function test_encryptValue() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // One typed value, one input: the same as encryptUint64, with an EncryptedInput back.
        EncryptedInput memory input = encryptValue(tvUint64(9), address(vault), alice);

        vm.prank(alice);
        vault.setEUint64(input.externalEuint64At(0), input.inputProof());

        assertEq(decryptPublic(vault.eUint64()), 9);
    }
    // [!endregion example]
}
