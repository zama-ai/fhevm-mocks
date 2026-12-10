// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FhevmProtocolConfig} from "../../../pkg/src/IFhevm.sol";
import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The example of `getFhevmCoprocessorConfigOf`: quoted from its region.
contract CoprocessorConfigExample is TestFhevm {
    // [!region getFhevmCoprocessorConfigOf]
    function test_aContractPointsAtTheCurrentStack() public {
        // EncryptedValues inherits ZamaEthereumConfig: its constructor stored the addresses of the FHEVM contracts.
        EncryptedValues values = new EncryptedValues();

        FhevmProtocolConfig memory config = getFhevmCoprocessorConfigOf(address(values));
        FhevmProtocolConfig memory stack = fhevm.protocol();
        assertEq(config.acl, stack.acl, "the ACL of the stack");
        assertEq(config.executor, stack.executor, "the FHEVM executor of the stack");
        assertEq(config.kmsVerifier, stack.kmsVerifier, "the KMS verifier of the stack");

        // An account with no configuration reads as zero addresses.
        assertEq(getFhevmCoprocessorConfigOf(makeAddr("alice")).acl, address(0));
    }

    // [!endregion getFhevmCoprocessorConfigOf]
}
