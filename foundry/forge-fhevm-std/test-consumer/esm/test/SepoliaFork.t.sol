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

/// A user cannot choose how the library prepares a fork (owner, 2026-12-08): the engine decides alone, and no
/// environment variable changes it, neither the former switch nor the test build's. On a stack the release supports
/// the fork is swapped, so its KMS verifier is the library's cleartext one.
contract NoUserSwitchTest is TestFhevm {
    function test_noEnvironmentVariableChangesHowAForkIsPrepared() public {
        if (vm.envOr("SKIP_FORK_TESTS", false)) vm.skip(true);
        if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) vm.skip(true);
        vm.setEnv("FHEVM_FORK_WRAPPER", "true");
        vm.setEnv("FHEVM_TEST_FORCE_NEWER_PATH", "true");

        FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");
        fhevm.createSelectFork(sepolia);

        (bool ok, bytes memory answer) = sepolia.kmsVerifier.staticcall(abi.encodeWithSignature("IS_CLEARTEXT()"));
        assertTrue(ok && answer.length == 32 && abi.decode(answer, (bool)), "an environment variable changed the way");
    }
}
