// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The example of `getCoprocessorConfig`: quoted from its region.
contract CoprocessorConfigExample is TestFhevm {
    // [!region getCoprocessorConfig]
    function test_readTheFhevmAddressesOfAContract() public {
        // EncryptedValues inherits ZamaEthereumConfig: its constructor stored the addresses of the FHEVM contracts.
        EncryptedValues values = new EncryptedValues();

        assertEq(getCoprocessorConfig(address(values)).ACLAddress, ZamaConfig.getEthereumCoprocessorConfig().ACLAddress);
        assertEq(
            getCoprocessorConfig(address(values)).CoprocessorAddress,
            ZamaConfig.getEthereumCoprocessorConfig().CoprocessorAddress
        );

        // An account with no configuration reads as zero addresses.
        assertEq(getCoprocessorConfig(makeAddr("alice")).ACLAddress, address(0));
    }

    // [!endregion getCoprocessorConfig]
}
