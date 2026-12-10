// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IHCULimit} from "../../../pkg/src/interfaces/IHCULimit.sol";
import {HostErrors} from "../contracts/HostErrors.sol";

/// @notice The examples of the errors of `IHCULimit`: quoted from their regions.
contract HcuLimitErrorsExample is TestFhevm {
    HostErrors internal probe;

    function setUp() public override {
        super.setUp();
        probe = new HostErrors();
    }

    // [!region hcuTransactionLimitExceeded]
    function test_runTooManyOperationsInOneTransaction() public {
        // 200 independent multiplications: shallow, but too many HCU for one transaction.
        vm.expectRevert(IHCULimit.HCUTransactionLimitExceeded.selector);
        probe.wide(200);
    }

    // [!endregion hcuTransactionLimitExceeded]

    // [!region hcuTransactionDepthLimitExceeded]
    function test_chainTooManyDependentOperations() public {
        // 40 multiplications, each one on the result of the previous one.
        vm.expectRevert(IHCULimit.HCUTransactionDepthLimitExceeded.selector);
        probe.deep(40);
    }

    // [!endregion hcuTransactionDepthLimitExceeded]
}
