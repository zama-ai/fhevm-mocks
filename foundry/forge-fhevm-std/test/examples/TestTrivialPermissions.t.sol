// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {IFHEVMExecutor} from "../../pkg/src/interfaces/IFHEVMExecutor.sol";

import {TestTrivialPermissions} from "./contracts/TestTrivialPermissions.sol";

/// Port of hardhat/v3/e2e/test/internal/TestTrivialPermissions.test.ts.
contract TestTrivialPermissionsTest is TestFhevm {
    TestTrivialPermissions internal testTrivialPermissions;
    address internal carol;

    function setUp() public override {
        super.setUp();
        vm.prank(makeAddr("alice"));
        testTrivialPermissions = new TestTrivialPermissions();
        carol = makeAddr("carol");
    }

    /// hardhat: 'should fail because missing ACL permission'
    // [!region missingPermission]
    function test_failsWithoutAclPermission() public {
        vm.expectPartialRevert(IFHEVMExecutor.ACLNotAllowed.selector);
        vm.prank(carol);
        testTrivialPermissions.computeFheAdd();
    }
    // [!endregion missingPermission]
}
