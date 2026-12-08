// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice FP-8 step 1 (the fix proposals, R-WRAP-ISO): the checks of `DummyNextAtF.t.sol` that do not depend on the
/// mode, run on a fork prepared by SWAPPING. Together with the wrapped run of `DummyNextAtF.t.sol`, a check that
/// passes in one mode and fails in the other is a difference between the two modes on F's code. Left out, by
/// design: "only the executor and HCULimit are wrapped" (C-F-02) and "no host code is replaced" (C-F-03). NOT
/// written blind.
contract DummyNextAtFSwapTest is DummyNextBase {
    constructor() {
        wrapMode = false;
    }

    /// @dev C-F-01 in swap mode: prepared, the stack is the entry's, not wrapped, cleartext verifier in use.
    function test_swapForkAtBFIsPrepared() public {
        if (!_begin(_anyScenario())) return;
        _checkPreparedAsWrap(_blk("B_F"));
    }

    /// @dev C-F-04 in swap mode: owner(), getPauserSetAddress(), getHCULimitAddress(), getVersion() as on the raw fork.
    function test_swapAtBFHostReadingsEqualTheRawFork() public {
        if (!_begin(_anyScenario())) return;
        _checkFootprint(_blk("B_F"));
    }

    /// @dev C-F-05 in swap mode: `setClearEuint32` has the raw fork's success and host/dApp events.
    function test_swapAtBFSetClearHasTheRawForkOutcome() public {
        if (!_begin(_anyScenario())) return;
        _checkOutcomeAndEventsMatchRaw(_blk("B_F"));
    }

    /// @dev C-F-06 in swap mode: zero meter after preparation, a reading after a call, the result recorded.
    function test_swapAtBFResultIsRecordedWithHcu() public {
        if (!_begin(_anyScenario())) return;
        _checkRecordingAndHcu(_blk("B_F"));
    }

    /// @dev C-F-07 in swap mode: an encrypted input is accepted and the sum has cleartext u + x.
    function test_swapAtBFEncryptedInputAddsToStoredValue() public {
        if (!_begin(_anyScenario())) return;
        _checkInputRecipe(_blk("B_F"));
    }

    /// @dev C-F-08 in swap mode: decryption returns the recorded cleartext; a reader the ACL refuses is refused.
    function test_swapAtBFDecryptionReturnsRecordedCleartext() public {
        if (!_begin(_anyScenario())) return;
        _checkDecryptionPath(_blk("B_F"));
    }

    /// @dev C-F-09 in swap mode: seedF's value, made before the fork, is unknown and refused.
    function test_swapAtBFSeedFValueIsRefusedAsUnknown() public {
        if (!_begin(_anyScenario())) return;
        _checkUnknownRefused(_blk("B_F"), seedF);
    }

    /// @dev C-F-10 in swap mode: slot, cleartext and HCU reading kept across selectFork round trips.
    function test_swapAtBFStateIsKeptAcrossSelectForkRoundTrips() public {
        if (!_begin(_anyScenario())) return;
        _checkLifeOfFork(_blk("B_F"));
    }

    /// @dev C-F-11 in swap mode: a result computed after a snapshot is forgotten after revertToState.
    function test_swapAtBFRevertToStateForgetsLaterResults() public {
        if (!_begin(_anyScenario())) return;
        _checkSnapshots(_blk("B_F"));
    }
}
