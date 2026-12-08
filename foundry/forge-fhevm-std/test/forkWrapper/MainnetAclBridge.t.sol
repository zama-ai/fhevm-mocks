// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../pkg/src/_private/LibForkPath.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

interface IAclBridge {
    function getConfidentialBridgeAddress() external view returns (address);
    function allowTransient(bytes32 handle, address account) external;
    function allowedTransient(bytes32 handle, address account) external view returns (bool);
}

/// PROPOSAL. The mainnet ACL names a ConfidentialBridge, a privileged caller; the ACL this
/// package vendors is compiled with no bridge, though both report `ACL v0.5.0`. Today's swap therefore takes
/// the bridge's rights away on a mainnet fork. The wrapper does not touch the ACL, so they stay.
///
/// `test_todaysSwapRemovesTheBridge` documents the defect as it is (it passes because the bridge call
/// reverts); `test_theWrapperKeepsTheBridge` shows the wrapper fixes it.
contract MainnetAclBridgeTest is TestFhevm {
    FhevmChain internal chain;
    uint256 internal blockNumber;
    address internal bridge;
    bytes32 internal handle;
    bool internal enabled;

    function setUp() public override {
        if (!ForkBlocks.enabled("mainnet")) return;
        chain = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "mainnet"), "mainnet");
        blockNumber = ForkBlocks.pinnedOrRecent(chain.rpcUrl, "MAINNET_FORK_BLOCK");

        // The deployed ACL, on a raw fork: the bridge it names may allow a handle nobody allowed to it.
        vm.createSelectFork(chain.rpcUrl, blockNumber);
        bridge = IAclBridge(chain.acl).getConfidentialBridgeAddress();
        handle = bytes32(
            (uint256(keccak256("a handle arriving through the bridge")) & ~uint256(0xffffffffffffffffffff))
                | (uint256(1) << 16) | (uint256(4) << 8)
        );
        vm.prank(bridge);
        IAclBridge(chain.acl).allowTransient(handle, address(this));
        assertTrue(IAclBridge(chain.acl).allowedTransient(handle, address(this)), "the deployed ACL lets the bridge");
        enabled = true;
    }

    function test_todaysSwapRemovesTheBridge() public {
        vm.skip(!enabled);
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        fhevm.createSelectFork(chain, blockNumber);

        assertEq(IAclBridge(chain.acl).getConfidentialBridgeAddress(), address(0), "the vendored ACL names no bridge");
        vm.prank(bridge);
        vm.expectRevert(abi.encodeWithSignature("SenderNotAllowed(address)", bridge));
        IAclBridge(chain.acl).allowTransient(handle, makeAddr("someone"));
    }

    function test_theWrapperKeepsTheBridge() public {
        vm.skip(!enabled);
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.NEWER);
        fhevm.createSelectFork(chain, blockNumber);

        assertEq(IAclBridge(chain.acl).getConfidentialBridgeAddress(), bridge, "the chain's ACL, with its bridge");
        address someone = makeAddr("someone");
        vm.prank(bridge);
        IAclBridge(chain.acl).allowTransient(handle, someone);
        assertTrue(IAclBridge(chain.acl).allowedTransient(handle, someone), "the bridge keeps its rights");
    }
}
