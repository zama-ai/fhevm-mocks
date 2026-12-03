// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";

/// @notice The examples of the anvil mirror: quoted from their regions. The test forks a local anvil node, and skips
///         when the run gives no `ANVIL_RPC_URL`: start a node with `anvil`, and set `ANVIL_RPC_URL`.
contract AnvilMirrorExample is TestFhevm {
    FhevmChain internal anvil;
    bool internal hasNode;

    function setUp() public override {
        super.setUp();
        // The test runs only when the run gives the URL of a node.
        if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) return;
        anvil = getFhevmChain("local", "anvil");
        hasNode = true;
    }

    function test_theMirrorDecidesWhatTheNodeKeeps() public {
        vm.skip(!hasNode);

        // [!region mirrorOff]
        // Mirror off: the library deploys the stack into the fork, and leaves the node as it was.
        fhevm.setAnvilMirror(false);
        uint256 onTheNodeBefore = codeSizeOnTheNode(anvil.acl);

        fhevm.createSelectFork(anvil);

        assertGt(anvil.acl.code.length, 0, "the fork holds the stack");
        assertEq(codeSizeOnTheNode(anvil.acl), onTheNodeBefore, "the node is unchanged");
        // [!endregion mirrorOff]

        // [!region mirrorOn]
        // Mirror on, the default: the library also writes the stack onto the node.
        fhevm.setAnvilMirror(true);

        fhevm.createSelectFork(anvil);

        assertGt(codeSizeOnTheNode(anvil.acl), 0, "the node keeps the stack after the test");
        // [!endregion mirrorOn]
    }

    /// The size of the code at `account` on the node itself, not in the fork: `eth_getCode` sent to the node.
    function codeSizeOnTheNode(address account) internal returns (uint256) {
        bytes memory code =
            vm.rpc(anvil.rpcUrl, "eth_getCode", string.concat("[\"", vm.toString(account), "\",\"latest\"]"));
        return code.length;
    }
}
