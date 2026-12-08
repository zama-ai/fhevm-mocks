// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FHEVM_TESTNET_GROUP} from "../../pkg/src/StdFhevmChains.sol";
import {FHEVM_DEVNET_GROUP} from "../../pkg/src/_private/FhevmPrivateGroups.sol";
import {DevnetChainsRegistry} from "../shared/DevnetChains.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/// @notice The devnet cases of the chain table and the fork functions, moved out of `test/examples/` (whose regions
///         the public docs quote) when devnet's entries left the published table (fix proposal FP-9). Each test
///         registers the devnet entries from the test-side fixture first: the group stays known to forge-fhevm-std.
contract DevnetGroupTest is TestFhevm, DevnetChainsRegistry {
    function setUp() public override {
        super.setUp();
        registerDevnetChains();
    }

    /// FR-45: the name of the group is not API; tests import it from `_private/`.
    function test_theGroupNameIsDevnet() public pure {
        assertEq(FHEVM_DEVNET_GROUP, "devnet");
    }

    function test_readADevnetChainByGroupAndChainId() public {
        assertEq(getFhevmChain("devnet", 11155111).chainAlias, "sepolia");
    }

    function test_hoodiDefaultsToDevnet_itsOnlyGroup() public {
        assertEq(defaultFhevmGroup("hoodi"), FHEVM_DEVNET_GROUP);
        // The aliases devnet shares with testnet keep testnet as their default.
        assertEq(defaultFhevmGroup("sepolia"), FHEVM_TESTNET_GROUP);
    }

    function test_changeTheDefaultGroupOfSepoliaToDevnet() public {
        assertEq(defaultFhevmGroup("sepolia"), FHEVM_TESTNET_GROUP);

        setDefaultFhevmGroup("sepolia", FHEVM_DEVNET_GROUP);

        assertEq(getFhevmChain("sepolia").fhevmGroup, FHEVM_DEVNET_GROUP);
    }

    function test_sepoliaRunsTwoStacks() public {
        FhevmChain[] memory onSepolia = getFhevmChains(11155111);
        assertEq(onSepolia.length, 2);

        FhevmChain[] memory all = fhevmChains();
        assertGt(all.length, onSepolia.length);
    }

    /// `vm.createFork` gives the library a URL only: with two stacks on Sepolia, the next SDK call cannot tell
    /// which one the test is on.
    function test_aForkThroughVmOfSepoliaIsAmbiguous() public {
        vm.skip(!ForkBlocks.enabled("sepolia"));
        FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        (, uint256 older) = ForkBlocks.recentPair(sepolia.rpcUrl);

        uint256 forkId = vm.createFork(sepolia.rpcUrl, older);
        fhevm.selectFork(forkId);

        try this.encryptUint32Externally(5) {
            fail();
        } catch (bytes memory reason) {
            assertTrue(vm.indexOf(string(reason), "AMBIGUOUS FHEVM GROUP") != type(uint256).max);
        }
    }

    function encryptUint32Externally(uint32 value) external returns (externalEuint32 handle) {
        (handle,) = encryptUint32(value, address(this), address(this));
    }
}
