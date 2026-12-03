// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {FhevmHCUMeter} from "../../../pkg/src/_private/FhevmVm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The examples of the HCU functions: quoted from their regions. `values` holds one encrypted value of each
///         type, and computes on them.
contract MeasureHcuExample is TestFhevm {
    /// `HCUTransactionDepthLimitExceeded()` of the HCU limit contract of the protocol.
    bytes4 internal constant DEPTH_EXCEEDED = bytes4(keccak256("HCUTransactionDepthLimitExceeded()"));

    EncryptedValues internal values;

    function setUp() public override {
        super.setUp();
        values = new EncryptedValues();
        values.store(makeAddr("alice"));
    }

    // [!region lastHCU]
    function test_readWhatACallCost() public {
        resetHCU();
        values.doubleUint64(3);

        FhevmHCUMeter memory hcu = lastHCU();

        assertGt(hcu.transaction, 0);
        // The deepest chain of dependent operations never costs more than the whole transaction.
        assertLe(hcu.maxHandle, hcu.transaction);
    }

    // [!endregion lastHCU]

    // [!region resetHCU]
    function test_measureEachCallOnItsOwn() public {
        resetHCU();
        values.addToUint32(1);
        uint256 first = lastHCU().transaction;

        resetHCU();
        values.addToUint32(1);
        uint256 second = lastHCU().transaction;

        // Without the second reset, the second reading would hold both calls.
        assertEq(second, first);
    }

    // [!endregion resetHCU]

    // [!region getHCU]
    function test_readWhatOneValueCost() public {
        values.addToUint32(1);
        euint32 sum = values.eUint32();
        uint256 cost = getHCU(sum);
        assertGt(cost, 0);

        // Later calls do not change the cost of `sum`.
        values.doubleUint64(3);
        assertEq(getHCU(sum), cost);

        // A handle that the stack never computed reads 0.
        assertEq(getHCU(euint32.wrap(keccak256("a handle from nowhere"))), 0);
    }

    // [!endregion getHCU]

    // [!region disableHCUDepthLimit]
    function test_liftTheDepthCap() public {
        // 40 dependent additions in one call: deeper than the depth cap.
        vm.expectRevert(DEPTH_EXCEEDED);
        values.doubleUint64(40);

        disableHCUDepthLimit();
        values.doubleUint64(40);

        // The transaction cap still applies: 120 additions cost more than one transaction may.
        vm.expectRevert();
        values.doubleUint64(120);
    }

    // [!endregion disableHCUDepthLimit]

    // [!region disableHCULimits]
    function test_liftEveryCap() public {
        disableHCULimits();

        // 120 dependent additions in one call: past the depth cap and the transaction cap.
        values.doubleUint64(120);
    }

    // [!endregion disableHCULimits]
}
