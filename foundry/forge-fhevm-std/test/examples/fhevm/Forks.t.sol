// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../../shared/ForkBlocks.sol";

/// @notice The examples of the fork functions of the `fhevm` cheatcodes: quoted from their regions. Each test forks
///         Sepolia, and skips when the run gives no RPC URL for Sepolia.
contract FhevmForksExample is TestFhevm {
    FhevmChain internal sepolia;
    uint256 internal newer;
    uint256 internal older;
    bool internal forked;

    function setUp() public override {
        super.setUp();
        if (!ForkBlocks.enabled("sepolia")) return;
        sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        (newer, older) = ForkBlocks.recentPair(sepolia.rpcUrl);
        forked = true;
    }

    // [!region createSelectFork]
    function test_forkSepoliaAtABlock() public {
        vm.skip(!forked);

        uint256 forkId = fhevm.createSelectFork(sepolia, older);

        assertTrue(fhevm.isForked());
        assertEq(fhevm.activeFork(), forkId);
        assertEq(block.chainid, sepolia.chainId);
        assertEq(block.number, older);
    }

    // [!endregion createSelectFork]

    // [!region createFork]
    function test_createAForkNowAndSelectItLater() public {
        vm.skip(!forked);

        uint256 forkId = fhevm.createFork(sepolia, older);
        // Created, not selected: the test still runs on the in-memory stack.
        assertFalse(fhevm.isForked());

        fhevm.selectFork(forkId);
        assertEq(fhevm.activeFork(), forkId);
        assertEq(block.chainid, sepolia.chainId);
    }

    // [!endregion createFork]

    // [!region selectFork]
    function test_switchBetweenTwoForks() public {
        vm.skip(!forked);

        uint256 atOlder = fhevm.createSelectFork(sepolia, older);
        uint256 atNewer = fhevm.createSelectFork(sepolia, newer);
        assertEq(block.number, newer);

        fhevm.selectFork(atOlder);
        assertEq(fhevm.activeFork(), atOlder);
        assertEq(block.number, older);

        fhevm.selectFork(atNewer);
        assertEq(block.number, newer);
    }

    // [!endregion selectFork]

    // [!region rollFork]
    function test_rollTheForkToAnotherBlock() public {
        vm.skip(!forked);

        fhevm.createSelectFork(sepolia, older);
        fhevm.rollFork(newer);

        assertEq(block.number, newer);
    }

    // [!endregion rollFork]

    // [!region ok]
    function test_ok_forkThroughFhevm() public {
        vm.skip(!forked);

        // OK: fhevm forks the chain, and prepares the FHEVM contracts of the fork for the test.
        fhevm.createSelectFork(sepolia, older);

        // The SDK functions work on the fork.
        (externalEuint32 handle,) = encryptUint32(5, address(this), address(this));
        assertTrue(externalEuint32.unwrap(handle) != bytes32(0));
    }

    // [!endregion ok]

    // [!region createForkNotOk]
    function test_notOk_createForkThroughVm() public {
        vm.skip(!forked);

        // Not OK: vm creates the fork from a URL, and the library never learns which stack of Sepolia it holds.
        uint256 forkId = vm.createFork(sepolia.rpcUrl, older);
        fhevm.selectFork(forkId);

        // Sepolia runs two FHEVM stacks, testnet and devnet: the next SDK call cannot tell which one the test is on.
        try this.encryptUint32Externally(5) {
            fail();
        } catch (bytes memory reason) {
            // vm.indexOf returns type(uint256).max when the text is not found.
            assertTrue(vm.indexOf(string(reason), "AMBIGUOUS FHEVM GROUP") != type(uint256).max);
        }
    }

    // [!endregion createForkNotOk]

    // [!region noProtocol]
    function test_aForkCreatedThroughVmHasNoKnownProtocol() public {
        vm.skip(!forked);

        // On the in-memory stack, the test knows its FHEVM contracts.
        assertTrue(fhevm.hasProtocol());

        // vm creates the fork from a URL, and the library never learns which stack of Sepolia the fork holds.
        uint256 forkId = vm.createFork(sepolia.rpcUrl, older);
        fhevm.selectFork(forkId);

        // No revert: hasProtocol answers false, and protocol returns three zero addresses.
        assertFalse(fhevm.hasProtocol());
        assertEq(fhevm.protocol().acl, address(0));
        assertEq(fhevm.protocol().executor, address(0));
        assertEq(fhevm.protocol().kmsVerifier, address(0));
    }

    // [!endregion noProtocol]

    // [!region protocolOnAFork]
    function test_aForkOfAChainHasTheProtocolOfThatChain() public {
        vm.skip(!forked);

        fhevm.createSelectFork(sepolia, older);

        // The chain form names the stack: the test knows the FHEVM contracts of the fork at once.
        assertTrue(fhevm.hasProtocol());
        assertEq(fhevm.protocol().acl, sepolia.acl);
        assertEq(fhevm.protocol().executor, sepolia.fhevmExecutor);
        assertEq(fhevm.protocol().kmsVerifier, sepolia.kmsVerifier);
    }

    // [!endregion protocolOnAFork]

    // [!region notOk]
    function test_notOk_forkThroughVm() public {
        vm.skip(!forked);

        // Not OK: vm forks the chain, and the library does not know the stack of the fork.
        vm.createSelectFork(sepolia.rpcUrl, older);

        // The next SDK call reverts with a FORK DRIFT message.
        vm.expectRevert();
        this.encryptUint32Externally(5);
    }

    function encryptUint32Externally(uint32 value) external returns (externalEuint32 handle) {
        (handle,) = encryptUint32(value, address(this), address(this));
    }

    // [!endregion notOk]

    /// The revert of `test_notOk_forkThroughVm` is the FORK DRIFT message, and no other revert.
    function test_aForkThroughVmRevertsWithForkDrift() public {
        vm.skip(!forked);
        vm.createSelectFork(sepolia.rpcUrl, older);

        try this.encryptUint32Externally(5) {
            fail();
        } catch Error(string memory message) {
            assertTrue(vm.indexOf(message, "FORK DRIFT") != type(uint256).max, message);
        }
    }
}
