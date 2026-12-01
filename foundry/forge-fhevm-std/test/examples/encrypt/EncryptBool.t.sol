// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEbool} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The example of the `encryptBool` reference page: quoted from its `example` region.
contract EncryptBoolExample is TestFhevm {
    // [!region example]
    function test_encryptBool() public {
        address alice = makeAddr("alice");
        Vault vault = new Vault();

        // Encrypt `true` as alice would, for the vault.
        (externalEbool handle, bytes memory proof) = encryptBool(true, address(vault), alice);

        // The proof is bound to the vault and to alice: alice sends it.
        vm.prank(alice);
        vault.setEBool(handle, proof);

        assertTrue(decryptPublic(vault.eBool()));
    }
    // [!endregion example]
}
