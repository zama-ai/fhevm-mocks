// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

contract SepoliaForkTest is TestFhevm {
    FhevmChain internal sepolia;
    bool internal forked;

    function setUp() public override {
        super.setUp();

        // The fast job of the CI sets SKIP_FORK_TESTS: every fork test skips, with no network call.
        if (vm.envOr("SKIP_FORK_TESTS", false)) return;
        // A run with no RPC URL for Sepolia skips too.
        if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) return;

        sepolia = getFhevmChain("testnet", "sepolia");
        fhevm.createSelectFork(sepolia);
        forked = true;
    }

    function test_theForkRunsOnSepolia() public {
        vm.skip(!forked);

        assertEq(block.chainid, sepolia.chainId);
        assertGt(sepolia.acl.code.length, 0, "the ACL of the testnet is deployed on the fork");
    }
}
