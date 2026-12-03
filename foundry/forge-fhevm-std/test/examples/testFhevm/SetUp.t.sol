// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The example of `setUp`: quoted from its region.
contract SetUpExample is TestFhevm {
    EncryptedValues internal values;

    // [!region setUp]
    function setUp() public override {
        super.setUp();
        values = new EncryptedValues();
        values.store(makeAddr("alice"));
    }

    // [!endregion setUp]

    function test_theStackIsReadyInSetUp() public {
        assertEq(plaintextOf(values.eUint32()), 32);
    }
}
