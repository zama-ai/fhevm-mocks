// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
import {StdFhevmVersion} from "../../pkg/src/StdFhevmVersion.sol";
// Private test hooks (not public API): M-141 depends on today's code.
import {_fhevmPrivate, NO_FORK} from "../../pkg/src/_private/FhevmVm.sol";

/// API contract cases ([C-11]): the test contract, the version, the anvil mirror option. No fork.
contract ApiContractBasicsTest is TestFhevm {
    // M-141 — API spec: E9 (PRIVATE HOOK `currentForkId`: depends on today's code)
    function testNoForkCurrentForkIdIsNoFork() public view {
        assertEq(NO_FORK, type(uint256).max, "NO_FORK");
        assertEq(_fhevmPrivate.currentForkId(), NO_FORK, "currentForkId without a fork");
    }

    // M-141 — API spec: E9
    function testNoForkVmActiveForkReverts() public view {
        bool reverted;
        try vm.activeFork() returns (uint256) {
            reverted = false;
        } catch {
            reverted = true;
        }
        assertTrue(reverted, "vm.activeFork() without a fork must revert");
    }

    // M-142 — API spec: §2.1 `activeFork` (forwarded to `vm.activeFork()`), E9
    function testNoForkFhevmActiveForkReverts() public view {
        bool reverted;
        try fhevm.activeFork() returns (uint256) {
            reverted = false;
        } catch {
            reverted = true;
        }
        assertTrue(reverted, "fhevm.activeFork() without a fork must revert");
    }

    // M-144 — API spec: §9 `StdFhevmVersion.VERSION` (the release number of the package, not F)
    function testVersionIsThePackageReleaseNumber() public view {
        string memory version =
            vm.parseJsonString(vm.readFile("../../versions.json"), ".packages['./foundry/forge-fhevm-std/pkg']");
        assertEq(StdFhevmVersion.VERSION, version, "StdFhevmVersion.VERSION");
    }

    // M-145 — API spec: §2.4 `anvilMirror` / `setAnvilMirror` (default true)
    function testAnvilMirrorDefaultsToTrueAndFollowsTheSetter() public {
        assertTrue(fhevm.anvilMirror(), "default");
        fhevm.setAnvilMirror(false);
        assertFalse(fhevm.anvilMirror(), "after setAnvilMirror(false)");
        fhevm.setAnvilMirror(true);
        assertTrue(fhevm.anvilMirror(), "after setAnvilMirror(true)");
    }
}

/// M-143: `setUp` overridden, calling `super.setUp()`.
contract ApiContractSetUpTest is TestFhevm {
    bool internal forkedBefore;
    bool internal forkedAfter;
    FhevmProtocolConfig internal protocolBefore;
    FhevmProtocolConfig internal protocolAfter;

    function setUp() public override {
        forkedBefore = fhevm.isForked();
        protocolBefore = fhevm.protocol();
        super.setUp();
        forkedAfter = fhevm.isForked();
        protocolAfter = fhevm.protocol();
    }

    // M-143 — API spec: §1 `setUp` (empty; in memory the call changes nothing)
    function testSuperSetUpLeavesIsForkedAndProtocolUnchanged() public view {
        assertEq(forkedAfter, forkedBefore, "isForked() across super.setUp()");
        assertEq(protocolAfter.acl, protocolBefore.acl, "protocol().acl across super.setUp()");
        assertEq(protocolAfter.executor, protocolBefore.executor, "protocol().executor across super.setUp()");
        assertEq(protocolAfter.kmsVerifier, protocolBefore.kmsVerifier, "protocol().kmsVerifier across super.setUp()");

        // And still unchanged when the test runs.
        FhevmProtocolConfig memory current = fhevm.protocol();
        assertEq(fhevm.isForked(), forkedBefore, "isForked() in the test");
        assertEq(current.acl, protocolBefore.acl, "protocol().acl in the test");
        assertEq(current.executor, protocolBefore.executor, "protocol().executor in the test");
        assertEq(current.kmsVerifier, protocolBefore.kmsVerifier, "protocol().kmsVerifier in the test");
    }
}
