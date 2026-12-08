// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

import {FhevmProtocolConfig} from "../../../pkg/src/IFhevm.sol";
import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {CoprocessorConfig} from "../../../pkg/src/_host/shared/LibFhevmCoprocessorConfig.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The deprecated `getCoprocessorConfig` and its private `CoprocessorConfig` struct, until they go in the next
///         minor version. The only file of the test suite that names them: every other test reads a contract's FHEVM
///         addresses with `getFhevmCoprocessorConfigOf`, as a `FhevmProtocolConfig`
///         (test/internal/NoDeprecatedCoprocessorConfig.t.sol). Also the example of its reference page.
contract DeprecatedCoprocessorConfigTest is TestFhevm {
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

    /// The deprecated function and its replacement read the same three addresses, field by field.
    function test_theDeprecatedFunctionReadsWhatItsReplacementReads() public {
        EncryptedValues values = new EncryptedValues();

        CoprocessorConfig memory deprecated = getCoprocessorConfig(address(values));
        FhevmProtocolConfig memory replacement = getFhevmCoprocessorConfigOf(address(values));

        assertEq(deprecated.ACLAddress, replacement.acl, "ACLAddress is acl");
        assertEq(deprecated.CoprocessorAddress, replacement.executor, "CoprocessorAddress is executor");
        assertEq(deprecated.KMSVerifierAddress, replacement.kmsVerifier, "KMSVerifierAddress is kmsVerifier");
        assertTrue(replacement.acl != address(0), "a configured contract: not the zero case");
    }

    /// With no configuration, both read three zero addresses.
    function test_anAccountWithNoConfigurationReadsAsZeroInBoth() public {
        address alice = makeAddr("alice");

        CoprocessorConfig memory deprecated = getCoprocessorConfig(alice);
        FhevmProtocolConfig memory replacement = getFhevmCoprocessorConfigOf(alice);

        assertEq(deprecated.ACLAddress, address(0));
        assertEq(deprecated.CoprocessorAddress, address(0));
        assertEq(deprecated.KMSVerifierAddress, address(0));
        assertEq(replacement.acl, address(0));
        assertEq(replacement.executor, address(0));
        assertEq(replacement.kmsVerifier, address(0));
    }
}
