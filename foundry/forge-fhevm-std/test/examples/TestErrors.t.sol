// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {IFHEVMExecutor} from "../../pkg/src/interfaces/IFHEVMExecutor.sol";

import {TestErrors} from "./contracts/TestErrors.sol";

/// Port of hardhat/v3/e2e/test/internal/TestErrors.test.ts.
contract TestErrorsTest is TestFhevm {
    TestErrors internal testErrors;
    address internal alice;

    function setUp() public override {
        super.setUp();
        alice = makeAddr("alice");
        vm.prank(alice);
        testErrors = new TestErrors();

        // Upstream runs this in the `it`, one transaction before `add`. `asEuint64` grants only a
        // TRANSIENT allowance, cleared when that transaction ends — which is what makes `add` revert.
        // A forge test body is a single transaction, so the init lives here: forge resets between
        // `setUp` and the test, restoring the two-transaction shape the assertion depends on.
        vm.prank(alice);
        testErrors.initCypherTextUint64NoAllow(123);
    }

    /// hardhat: 'Test ACL error permissions'
    function test_aclErrorPermissions() public {
        vm.expectPartialRevert(IFHEVMExecutor.ACLNotAllowed.selector);
        vm.prank(alice);
        testErrors.add(456);
    }
}
