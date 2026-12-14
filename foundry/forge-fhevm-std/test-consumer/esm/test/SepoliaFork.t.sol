// [!region sepolia-fork]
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

// [!endregion sepolia-fork]

/// A user cannot choose how the library prepares a fork (owner, 2026-12-08): the engine decides alone, and no
/// environment variable changes it, neither the former switch nor the test build's. The same chain, forked without
/// and then with those variables, is prepared the same way: on a stack the release supports, swapped (its KMS
/// verifier is the library's cleartext one); on a newer one, not. The test holds whichever way Sepolia runs.
contract NoUserSwitchTest is TestFhevm {
    function test_noEnvironmentVariableChangesHowAForkIsPrepared() public {
        if (vm.envOr("SKIP_FORK_TESTS", false)) vm.skip(true);
        if (bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length == 0) vm.skip(true);
        FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");

        fhevm.createSelectFork(sepolia);
        bool swappedWithout = _kmsVerifierIsCleartext(sepolia);

        vm.setEnv("FHEVM_FORK_WRAPPER", "true");
        vm.setEnv("FHEVM_TEST_FORCE_NEWER_PATH", "true");
        fhevm.createSelectFork(sepolia);

        assertEq(_kmsVerifierIsCleartext(sepolia), swappedWithout, "an environment variable changed the way");
    }

    function _kmsVerifierIsCleartext(FhevmChain memory chain) private view returns (bool) {
        (bool ok, bytes memory answer) = chain.kmsVerifier.staticcall(abi.encodeWithSignature("IS_CLEARTEXT()"));
        return ok && answer.length == 32 && abi.decode(answer, (bool));
    }
}
