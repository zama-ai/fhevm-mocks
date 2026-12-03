// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";

/// @notice The example of the `fhevm` cheatcodes: quoted from its region.
contract FhevmHandleExample is TestFhevm {
    // [!region fhevm]
    function test_theFhevmHandleNeedsNoImport() public {
        // fhevm is a member of the test contract, as vm is.
        assertFalse(fhevm.isForked());

        uint256 snapshot = fhevm.snapshotState();
        assertTrue(fhevm.revertToState(snapshot));
    }

    // [!endregion fhevm]
}
