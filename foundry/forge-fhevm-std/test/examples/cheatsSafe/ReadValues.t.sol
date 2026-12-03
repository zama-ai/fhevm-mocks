// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, euint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The examples of `plaintextOf`, `hasPlaintext` and `tryPlaintextOf`: quoted from their regions.
///         `values` holds one encrypted value of each type, that no account may decrypt.
contract ReadValuesExample is TestFhevm {
    EncryptedValues internal values;
    address internal alice;

    function setUp() public override {
        super.setUp();
        values = new EncryptedValues();
        alice = makeAddr("alice");
        values.store(alice);
    }

    // [!region plaintextOf]
    function test_readAValueThatNoAccountMayDecrypt() public {
        // No permission needed: the test reads the value behind each handle directly.
        assertEq(plaintextOf(values.eUint32()), 32);
        assertTrue(plaintextOf(values.eBool()));
        assertEq(plaintextOf(values.eAddress()), alice);

        values.addToUint32(10);
        assertEq(plaintextOf(values.eUint32()), 42);
    }

    // [!endregion plaintextOf]

    // [!region plaintextOfReverts]
    function test_plaintextOfRevertsWithNoValue() public {
        // The zero handle holds no value. Call `plaintextOf` through `this`, so that the revert is the revert of a call.
        vm.expectRevert();
        this.plaintextOfExternally(euint32.wrap(bytes32(0)));
    }

    function plaintextOfExternally(euint32 value) external returns (uint32) {
        return plaintextOf(value);
    }

    // [!endregion plaintextOfReverts]

    // [!region hasPlaintext]
    function test_checkThatTheStackHoldsAValue() public {
        assertTrue(hasPlaintext(values.eUint32()));

        // The zero handle holds no value: `hasPlaintext` returns false, and never reverts.
        assertFalse(hasPlaintext(euint32.wrap(bytes32(0))));
    }

    // [!endregion hasPlaintext]

    // [!region tryPlaintextOf]
    function test_tellAStoredValueFromNoValue() public {
        (bool exists, uint64 clear) = tryPlaintextOf(values.eUint64());
        assertTrue(exists);
        assertEq(clear, 64);

        // No value: `clear` is 0, and `exists` is false.
        (exists, clear) = tryPlaintextOf(euint64.wrap(bytes32(0)));
        assertFalse(exists);
        assertEq(clear, 0);
    }

    // [!endregion tryPlaintextOf]
}
