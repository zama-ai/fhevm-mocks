// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {SumDapp} from "../fork/InMemoryUseBeforeTheFirstFork.t.sol";

/**
 * @notice A KNOWN LIMITATION, documented in docs/concepts/local-and-forked-stacks.md ("Use FHEVM after the first
 *         fork"): a use of FHEVM before the first fork is not supported, and its results are undefined. On an anvil
 *         node they depend on what the node already holds. This file proves the case that breaks: the node already
 *         holds the library's stack, from an earlier run or from another test contract of the same run.
 *
 * @dev WHY IT BREAKS. The in-memory stack and the node's stack share the proxy addresses, not the implementation
 *      addresses. Foundry starts the first fork from the storage that the test touched in memory, so the fork's
 *      proxies hold the node's code and the in-memory implementation slots, which name no contract on the node.
 *      The library reads the stack through those proxies and refuses it.
 *
 * @dev WHY A SEPARATE FOLDER. A test cannot put the stack on the node and still use FHEVM before its first fork. The
 *      node gets the stack from the step before this one: `npm run test-engine:anvil` runs test/anvil/* first, whose
 *      `AnvilForkTest` mirrors the stack onto the node, then this folder on the same node. Each test first checks
 *      that the node holds the stack and fails when it does not, so a fresh node never makes it pass for nothing.
 *      The tests never write the node (`setAnvilMirror(false)`), so they find it as the step before left it.
 */
contract InMemoryUseBeforeTheForkOfAReusedAnvilNodeTest is TestFhevm {
    string internal constant NOT_A_HOST_CONTRACT = "ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT";

    FhevmChain internal anvil;
    bool internal hasNode;

    function setUp() public override {
        super.setUp();
        if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) return; // opt in: ANVIL_RPC_URL
        anvil = getFhevmChain("local", "anvil");
        hasNode = true;
    }

    /// AVOID: FHEVM used in memory, then a fork of a node that holds the stack. The fork is refused.
    function test_AVOID_useBeforeTheFirstFork_onANodeHoldingTheStack_breaksTheFork() public {
        vm.skip(!hasNode);
        _requireTheNodeHoldsTheStack();
        fhevm.setAnvilMirror(false);
        // [!region avoid]
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum(); // a use of FHEVM before the first fork

        try fhevm.createSelectFork(anvil) {
            fail("the fork of a node holding the stack worked after a use in memory");
        } catch (bytes memory reason) {
            // ENTRY NAMES A CONTRACT THAT IS NOT A HOST CONTRACT
            assertTrue(vm.indexOf(string(reason), NOT_A_HOST_CONTRACT) != type(uint256).max, string(reason));
        }
        // [!endregion avoid]
    }

    /// DO: the fork first, then FHEVM. The same node, and the stack works.
    function test_DO_forkFirst_onANodeHoldingTheStack_works() public {
        vm.skip(!hasNode);
        _requireTheNodeHoldsTheStack();
        fhevm.setAnvilMirror(false);
        // [!region do]
        fhevm.createSelectFork(anvil); // fork before any use of FHEVM in the test

        SumDapp onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();

        assertEq(plaintextOf(onFork.sum()), 7);
        // [!endregion do]
    }

    /// The fixture: the node holds the stack. Read from the node itself, with no fork.
    function _requireTheNodeHoldsTheStack() private {
        bytes memory code = vm.rpc(
            anvil.rpcUrl, "eth_getCode", string.concat("[\"", vm.toString(anvil.fhevmExecutor), "\",\"latest\"]")
        );
        assertGt(
            code.length,
            0,
            "fixture: the node does not hold the stack; run test/anvil/* on this node first (npm run test:anvil)"
        );
    }
}
