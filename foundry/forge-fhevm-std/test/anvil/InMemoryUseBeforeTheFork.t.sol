// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ACL_ADDRESS} from "../../pkg/src/_host/_internal/LocalHostAddresses.sol";
import {SumDapp} from "../fork/InMemoryUseBeforeTheFirstFork.t.sol";

interface IAclPermissions {
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}

/**
 * @notice The KNOWN LIMITATION of docs/concepts/local-and-forked-stacks.md ("Use FHEVM after the first fork"), on a
 *         fork of an anvil node: the node gets the library's stack at the in-memory addresses, so a use of FHEVM
 *         before the fork shows on the fork. Opt in with `ANVIL_RPC_URL`, as the other anvil tests. The node is not
 *         written (`setAnvilMirror(false)`), so these tests leave it as they found it.
 */
contract InMemoryUseBeforeTheAnvilForkTest is TestFhevm {
    address internal constant ALICE = address(0xA11CE);

    FhevmChain internal anvil;
    bool internal hasNode;

    function setUp() public override {
        super.setUp();
        if (bytes(vm.envOr("ANVIL_RPC_URL", string(""))).length == 0) return;
        anvil = getFhevmChain("local", "anvil");
        hasNode = true;
    }

    function _forkAnvil() internal {
        fhevm.setAnvilMirror(false);
        fhevm.createSelectFork(anvil);
    }

    /// The value: the fork holds the record of a sum computed in memory.
    function test_aSumInMemoryBeforeTheFork_showsOnTheAnvilFork() public {
        vm.skip(!hasNode);
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        euint64 sum = inMemory.sum();

        _forkAnvil();

        assertTrue(hasPlaintext(sum), "the anvil fork holds the record of the in-memory stack");
    }

    /// The permission: the fork's ACL holds a permission granted in memory. Anvil has the chain id of memory, so
    /// the ACL answers for the in-memory handle.
    function test_aPermissionInMemoryBeforeTheFork_showsOnTheAnvilFork() public {
        vm.skip(!hasNode);
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        inMemory.allowSumTo(ALICE);
        bytes32 sum = euint64.unwrap(inMemory.sum());

        _forkAnvil();

        assertTrue(
            IAclPermissions(ACL_ADDRESS).persistAllowed(sum, ALICE),
            "the anvil fork's ACL holds the in-memory permission"
        );
    }

    /// The twin: the fork first, then the sum: the record is the fork's own.
    function test_forkFirst_theAnvilForkStartsClean() public {
        vm.skip(!hasNode);
        _forkAnvil();

        SumDapp onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();

        assertEq(plaintextOf(onFork.sum()), 7);
    }
}
