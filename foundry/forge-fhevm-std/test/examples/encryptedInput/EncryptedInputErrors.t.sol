// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {LibEncryptedInput} from "../../../pkg/src/LibEncryptedInput.sol";
import {Vault} from "../../encrypt/Vault.sol";

/// @notice The examples of the errors of `EncryptedInput`: quoted from their regions. An accessor runs inside the
///         test, so each test lets `vm.expectRevert` catch an internal revert, with the `allow_internal_expect_revert`
///         setting.
contract EncryptedInputErrorsExample is TestFhevm {
    Vault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new Vault();
        alice = makeAddr("alice");
    }

    // [!region indexOutOfBounds]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_readPastTheLastValue() public {
        EncryptedInput memory input = encryptValues(tvUint32(5), tvBool(true), address(vault), alice);

        // The input holds 2 values, at index 0 and 1.
        vm.expectRevert(abi.encodeWithSelector(LibEncryptedInput.IndexOutOfBounds.selector, 2, 2));
        input.externalEuint32At(2);
    }

    // [!endregion indexOutOfBounds]

    // [!region typeMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_readAValueWithTheWrongAccessor() public {
        EncryptedInput memory input = encryptValues(tvUint32(5), tvBool(true), address(vault), alice);

        // Value 1 is the ebool: the test reads it with the wrong accessor.
        // The ebool has the type id 0; externalEuint32At reads an euint32, type id 4.
        vm.expectRevert(abi.encodeWithSelector(LibEncryptedInput.TypeMismatch.selector, 1, 4, 0));
        input.externalEuint32At(1);
    }

    // [!endregion typeMismatch]

    // [!region indexMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_anInputWithSwappedValuesIsRefused() public {
        EncryptedInput memory input = encryptValues(tvUint32(5), tvUint32(6), address(vault), alice);

        // An input that encryptValues did not build: its two handles swapped. Never write the fields of an
        // EncryptedInput. The handle at index 0 is the value at position 1.
        (input._h[0], input._h[1]) = (input._h[1], input._h[0]);
        vm.expectRevert(abi.encodeWithSelector(LibEncryptedInput.IndexMismatch.selector, 0, 1));
        input.externalEuint32At(0);
    }

    // [!endregion indexMismatch]

    // [!region chainIdMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_anInputForAnotherChainIsRefused() public {
        EncryptedInput memory input = encryptValues(tvUint32(5), tvUint32(6), address(vault), alice);

        // An input that encryptValues did not build: its chain id changed to 1. Its handles carry this chain.
        input._cid = 1;
        vm.expectRevert(abi.encodeWithSelector(LibEncryptedInput.ChainIdMismatch.selector, 0, 1, block.chainid));
        input.externalEuint32At(0);
    }

    // [!endregion chainIdMismatch]

    // [!region versionMismatch]
    /// forge-config: default.allow_internal_expect_revert = true
    function test_anInputOfAnotherVersionIsRefused() public {
        EncryptedInput memory input = encryptValues(tvUint32(5), tvUint32(6), address(vault), alice);
        uint8 version = input.version();

        // An input that encryptValues did not build: its version changed. Its handles carry the real one.
        input._ver = version + 1;
        vm.expectRevert(abi.encodeWithSelector(LibEncryptedInput.VersionMismatch.selector, 0, version + 1, version));
        input.externalEuint32At(0);
    }

    // [!endregion versionMismatch]
}
