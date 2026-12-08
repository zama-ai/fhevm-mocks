// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// API contract cases ([C-11]): `fhevm.snapshotState` / `fhevm.revertToState` in memory (API spec §2.3).
contract ApiContractSnapshotTest is ApiContractBase {
    // M-205 — API spec: §2.3 `snapshotState` / `revertToState` (replay and SDK context restored)
    function testRevertToStateInMemoryReturnsTrueAndForgetsAHandleComputedAfterTheSnapshot() public {
        ApiContractDapp dapp = _deployDapp();

        uint256 snapshotId = fhevm.snapshotState();
        euint64 h = _computeSum(dapp, 3, 4);
        // Precondition (spec C5 [D-C-MEM]): the handle is recorded before the revert.
        assertTrue(hasPlaintext(h), "precondition: recorded before revertToState");

        bool success = fhevm.revertToState(snapshotId);

        assertTrue(success, "revertToState returns true");
        assertFalse(hasPlaintext(h), "hasPlaintext(h) after revertToState");
    }
}
