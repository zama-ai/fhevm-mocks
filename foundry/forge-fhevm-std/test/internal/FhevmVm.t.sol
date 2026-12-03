// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibFhevmProtocol} from "../../pkg/src/_private/LibFhevmProtocol.sol";
import {FHEVM_VM_ADDRESS, _fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {FHECounterPublicDecrypt} from "../examples/contracts/FHECounterPublicDecrypt.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/// The `fhevm` handle is in place after `setUp`, and is one object in every fork.
contract FhevmVmTest is TestFhevm {
    function test_isEtchedAndInitializedAfterSetUp() public view {
        assertGt(FHEVM_VM_ADDRESS.code.length, 0, "etched");
        assertTrue(_fhevmPrivate.initialized(), "initialized");
        assertTrue(vm.isPersistent(FHEVM_VM_ADDRESS), "persistent");
    }

    function test_initializeTwiceIsANoOp() public {
        _fhevmPrivate.initialize();
        assertTrue(_fhevmPrivate.initialized());
    }

    /// The whole point of a persistent account: the same instance, with its state, after a fork, after a
    /// second fork, and after switching back.
    ///
    /// SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com forge test --match-contract FhevmVmTest
    function test_isOneObjectInEveryFork() public {
        // Opt in, not the URL (rules.md §7.3): see SepoliaFHETestAdd.t.sol.
        vm.skip(!ForkBlocks.enabled("sepolia"));
        FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");

        (uint256 blockA, uint256 blockB) = ForkBlocks.recentPair(sepolia.rpcUrl);

        uint256 forkA = vm.createSelectFork(sepolia.rpcUrl, blockA);
        assertTrue(_fhevmPrivate.initialized(), "carried into fork A");

        uint256 forkB = vm.createSelectFork(sepolia.rpcUrl, blockB);
        assertTrue(_fhevmPrivate.initialized(), "carried into fork B");

        vm.selectFork(forkA);
        assertTrue(_fhevmPrivate.initialized(), "still there back on fork A");
        assertTrue(forkA != forkB, "two forks");
    }

    /**
     * ONE CLEARTEXT STORE PER CONTEXT. Each fork is upgraded on first contact and gets its own
     * `CleartextDB` then -- not persistent, because it belongs to that chain's state and must come and go
     * with it. Switching back finds the same one.
     *
     * This is the property the per-context event processor used to carry: values reconstructed for fork A
     * must not answer on fork B, where the handles they describe were never minted. The store keeps it for
     * a better reason -- it IS chain state now, so forge's own fork isolation does the work.
     */
    function test_eachContextHasItsOwnCleartextStore() public {
        vm.skip(!ForkBlocks.enabled("sepolia"));
        FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        address inMemory = LibFhevmProtocol.currentConfig().cleartextDb;
        assertTrue(inMemory != address(0), "the in-memory stack has one from the constructor");

        (uint256 blockA, uint256 blockB) = ForkBlocks.recentPair(sepolia.rpcUrl);

        uint256 forkA = fhevm.createSelectFork(sepolia, blockA);
        address onA = LibFhevmProtocol.currentConfig().cleartextDb;
        assertTrue(onA != address(0) && onA != inMemory, "A has its own");
        assertFalse(vm.isPersistent(onA), "and it is not persistent");
        assertEq(LibFhevmProtocol.currentConfig().executor, sepolia.fhevmExecutor, "reached through Sepolia's stack");

        fhevm.createSelectFork(sepolia, blockB);
        address onB = LibFhevmProtocol.currentConfig().cleartextDb;
        assertTrue(onB != onA && onB != inMemory, "B has its own");

        fhevm.selectFork(forkA);
        assertEq(LibFhevmProtocol.currentConfig().cleartextDb, onA, "A's is A's again");
        assertGt(onA.code.length, 0, "and it has code here");
    }

    // -- The one predicate: ask the cleartext verifier, or rebuild ----------------------------------------

    /// On the local cleartext stack the verifier is asked directly, unless the run forces the rebuilt path.
    /// Forced through the setter, never `vm.setEnv` (rules.md 7.5).
    function test_useCleartextVerifierFollowsTheStackAndTheFlag() public {
        assertTrue(_fhevmPrivate.useCleartextVerifier(), "local cleartext: ask it");

        _fhevmPrivate.setForceProductionPath(true);
        assertFalse(_fhevmPrivate.useCleartextVerifier(), "forced: rebuild");
        _fhevmPrivate.setForceProductionPath(false);
        assertTrue(_fhevmPrivate.useCleartextVerifier(), "and back");

        _fhevmPrivate.setProtocol(makeAddr("acl"), makeAddr("production-executor"), makeAddr("kms"));
        assertFalse(_fhevmPrivate.useCleartextVerifier(), "a stack that is not cleartext is never asked directly");
    }

    /// The rebuilt path WORKS on the cleartext stack too: forced, encrypt and public decrypt still agree —
    /// the cleartext stack registers the cleartext signers this package holds, so the rebuilt proofs pass.
    function test_theRebuiltPathWorksOnTheCleartextStack() public {
        _fhevmPrivate.setForceProductionPath(true);
        FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();
        address alice = makeAddr("alice");
        (externalEuint32 v, bytes memory proof) = encryptUint32(9, address(counter), alice);
        vm.prank(alice);
        counter.increment(v, proof);
        assertEq(decryptPublic(counter.getCount()), 9);
    }
}
