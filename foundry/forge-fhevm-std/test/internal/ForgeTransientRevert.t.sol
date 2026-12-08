// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

/// A contract of its own: the question is about transient storage between external calls.
contract TransientSlot {
    function write(uint256 value) external {
        assembly {
            tstore(0, value)
        }
    }

    function read() external view returns (uint256 value) {
        assembly {
            value := tload(0)
        }
    }
}

/// PINS FORGE'S BEHAVIOUR: `revertToState` RESTORES transient storage to its value at the snapshot; it does not
/// wipe it. `ForkHCULimitWrapper` and the fork-time self-check (`LibHackCheck`)
/// rely on it: the revert undoes every temporary trace of the check, so no clean-up runs after it. A forge upgrade
/// that changes the behaviour fails here first.
///
/// To tell "restored" from "wiped", the slot holds a NON-ZERO value at the snapshot: a slot written only after
/// the snapshot reads 0 either way and proves nothing.
contract ForgeTransientRevertTest is Test {
    TransientSlot internal slot;

    function setUp() public {
        slot = new TransientSlot();
    }

    function test_revertToStateRestoresTransientStorageToItsSnapshotValue() public {
        slot.write(1);
        uint256 snapshot = vm.snapshotState();
        slot.write(2);

        vm.revertToState(snapshot);

        assertEq(slot.read(), 1, "not the value the slot held at the snapshot");
    }

    function test_revertToStateClearsATransientSlotWrittenOnlyAfterTheSnapshot() public {
        uint256 snapshot = vm.snapshotState();
        slot.write(2);

        vm.revertToState(snapshot);

        assertEq(slot.read(), 0, "a write made after the snapshot survived the revert");
    }
}
