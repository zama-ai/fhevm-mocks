// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibFhevmFail} from "../../pkg/src/_private/LibFhevmFail.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {DevnetChains} from "../shared/DevnetChains.sol";

/// THE ENTRY MUST DESCRIBE THE FORKED CHAIN, AND ONE DEPLOYMENT OF IT. `fhevm.createSelectFork` refuses, by name,
/// an entry whose chain id is another chain's, an entry whose KMSGeneration does not fit the chain (only the
/// canonical chain of a group has one), and an entry that mixes two deployments. Each case is the testnet entry
/// of Sepolia with one field changed; the unchanged entry, forked the same way, is the twin that is accepted.
contract EntryRefusalsTest is TestFhevm {
    bytes32 private constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    bool internal forkable;
    FhevmChain internal sepolia;
    uint256 internal blockNumber;

    function setUp() public override {
        if (!ForkBlocks.enabled("sepolia")) return;
        sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        blockNumber = ForkBlocks.pinnedOrRecent(sepolia.rpcUrl, "SEPOLIA_FORK_BLOCK");
        forkable = true;
    }

    /// The twin: the entry as published is accepted.
    function test_theSepoliaEntryIsAccepted() public {
        vm.skip(!forkable);
        fhevm.createSelectFork(sepolia, blockNumber);
        assertTrue(fhevm.isForked(), "not on a fork");
    }

    function test_anEntryWithAnotherChainIdIsRefused() public {
        vm.skip(!forkable);
        FhevmChain memory entry = sepolia;
        entry.chainId = 1;
        vm.expectRevert(
            bytes(LibFhevmFail.entryChainIdMismatch(entry.fhevmGroup, entry.chainAlias, 1, sepolia.chainId))
        );
        fhevm.createSelectFork(entry, blockNumber);
    }

    /// Sepolia is the canonical chain of the testnet group: its entry must name a KMSGeneration.
    function test_aCanonicalEntryWithoutKmsGenerationIsRefused() public {
        vm.skip(!forkable);
        FhevmChain memory entry = sepolia;
        entry.kmsGeneration = address(0);
        vm.expectRevert(
            bytes(
                LibFhevmFail.kmsGenerationNotCanonical(
                    entry.fhevmGroup, entry.chainAlias, entry.chainId, sepolia.chainId, address(0)
                )
            )
        );
        fhevm.createSelectFork(entry, blockNumber);
    }

    /// The KMSGeneration of another deployment on the same chain: its code holds the other deployment's ACL.
    function test_anEntryThatMixesTwoDeploymentsIsRefused() public {
        vm.skip(!forkable);
        FhevmChain memory entry = sepolia;
        entry.kmsGeneration = _otherKmsGenerationOnSepolia();

        // A raw fork, only to read what the message names: the implementation behind the other KMSGeneration.
        vm.createSelectFork(sepolia.rpcUrl, blockNumber);
        address impl = address(uint160(uint256(vm.load(entry.kmsGeneration, IMPLEMENTATION_SLOT))));
        assertGt(entry.kmsGeneration.code.length, 0, "the other KMSGeneration is not deployed at this block");
        assertTrue(impl != address(0), "the other KMSGeneration is not a proxy at this block");

        vm.expectRevert(
            bytes(
                LibFhevmFail.entryMixesDeployments(
                    entry.fhevmGroup, entry.chainAlias, "kmsGeneration", entry.kmsGeneration, impl, "acl", entry.acl
                )
            )
        );
        fhevm.createSelectFork(entry, blockNumber);
    }

    /// @dev The KMSGeneration of the other deployment on Sepolia, found by chain id: the fixture's order may change.
    function _otherKmsGenerationOnSepolia() private view returns (address found) {
        for (uint256 i = 0; i < DevnetChains.COUNT; i++) {
            (, FhevmChainData memory other) = DevnetChains.at(i);
            if (other.chainId == sepolia.chainId) found = other.kmsGeneration;
        }
        assertTrue(found != address(0), "the fixture has no other deployment with a KMSGeneration on Sepolia");
        assertTrue(found != sepolia.kmsGeneration, "the other deployment is the same one");
    }
}
