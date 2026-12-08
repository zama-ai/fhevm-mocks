// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice Blind tests of rows D-N-PARTIAL, D-N-PREPARED, D-N-HOST-SET and D-N-RULES of table D-N
/// (DUMMY-NEXT-PLAN.md) at B_N, all Postponed until Q-N-LIFT (D-N-HOST-SET also until Q-N-HOST-SET). Every
/// expectation is conditional on T-N-PRODUCTION-LIKE. No test here makes a D-N-S-NEXT call.
contract DummyNextAtNTest is DummyNextBase {
    /// @dev Catalog C-N-01. D-N-PARTIAL (POSTPONED until Q-N-LIFT), scenarios with `partial-bump`: R-FF-READ reads
    /// "newer than F" (the executor above F's tables, none below), so `fhevm.createSelectFork(entry, B_N)` gets row
    /// `wrap` and is not refused (FT-FORGE-FORK-NEXT, rank must have). Today's code is expected to fail here (listed
    /// case under table FF: a deployment newer than F is refused).
    function test_postponedPartialBumpForkAtBNIsPreparedAsWrap() public {
        if (!_begin(_partialBumpScenarios())) return;
        _checkPreparedAsWrap(_blk("B_N"));
    }

    /// @dev Catalog C-N-02. D-N-PREPARED (POSTPONED until Q-N-LIFT), any defined scenario: not refused, row `wrap`
    /// (R-FF-READ, R-FF-WRAP); relies on PauserSet, never bumped, not stopping R-FF-READ (gap 8). For S-N-DUM,
    /// D-N-PARTIAL is the first matching row and gives the same expectation.
    function test_postponedForkAtBNIsPreparedAsWrap() public {
        if (!_begin(_definedScenarios())) return;
        _checkPreparedAsWrap(_blk("B_N"));
    }

    /// @dev Catalog C-N-03. D-N-HOST-SET (POSTPONED until Q-N-LIFT and Q-N-HOST-SET; UNDEFINED until Q-N-HOST-SET
    /// accepts X-N-HOST-SET as hostSet(r_N)), gap 5 "which proxies" and "fresh contracts" at B_N.
    function test_postponedAtBNOnlyExecutorAndHcuLimitAreWrapped() public {
        if (!_begin(_definedScenarios())) return;
        _checkWrapsExecutorAndHcuLimit(_blk("B_N"));
    }

    /// @dev Catalog C-N-04. D-N-HOST-SET (POSTPONED until Q-N-LIFT and Q-N-HOST-SET), R-FF-WRAP and gap 5
    /// "delegation" at B_N: the upgraded executor's implementation is still the one that runs, no host code replaced.
    /// Except the `InputVerifier`: B_N is a future stack, whose hack swaps it (owner,
    /// 2026-12-08). That exception is NOT written blind.
    function test_postponedAtBNNoHostCodeIsReplaced() public {
        if (!_begin(_definedScenarios())) return;
        _checkNoHostCodeReplaced(_blk("B_N"), true);
    }

    /// @dev Catalog C-N-05. D-N-HOST-SET (POSTPONED until Q-N-LIFT and Q-N-HOST-SET), gap 5 "footprint" and
    /// "static call" at B_N: the executor still reports N's version on the wrapped fork, as on the raw fork.
    function test_postponedAtBNHostReadingsEqualTheRawFork() public {
        if (!_begin(_definedScenarios())) return;
        _checkFootprint(_blk("B_N"));
    }

    /// @dev Catalog C-N-06. D-N-RULES (POSTPONED until Q-N-LIFT), R-FF-OUTCOMES item 1, which compares the events of
    /// the contracts the scenario changed (the executor for S-N-DUM).
    function test_postponedAtBNSetClearHasTheRawForkOutcome() public {
        if (!_begin(_definedScenarios())) return;
        _checkOutcomeAndEventsMatchRaw(_blk("B_N"));
    }

    /// @dev Catalog C-N-07. D-N-RULES (POSTPONED until Q-N-LIFT), gap 5 "self-test", "HCU readings", "recording",
    /// R-FF-OUTCOMES item 3.
    function test_postponedAtBNResultIsRecordedWithHcu() public {
        if (!_begin(_definedScenarios())) return;
        _checkRecordingAndHcu(_blk("B_N"));
    }

    /// @dev Catalog C-N-08. D-N-RULES (POSTPONED until Q-N-LIFT), input recipe of gap 13, R-FF-OUTCOMES items 2 and
    /// 3, R-FF-SIGNERS.
    function test_postponedAtBNEncryptedInputAddsToStoredValue() public {
        if (!_begin(_definedScenarios())) return;
        _checkInputRecipe(_blk("B_N"));
    }

    /// @dev Catalog C-N-09. D-N-RULES (POSTPONED until Q-N-LIFT), gap 5 "SDK path", R-FF-OUTCOMES item 3.
    function test_postponedAtBNDecryptionReturnsRecordedCleartext() public {
        if (!_begin(_definedScenarios())) return;
        _checkDecryptionPath(_blk("B_N"));
    }

    /// @dev Catalog C-N-10. D-N-RULES (POSTPONED until Q-N-LIFT), gap 5 "life of the fork".
    function test_postponedAtBNStateIsKeptAcrossSelectForkRoundTrips() public {
        if (!_begin(_definedScenarios())) return;
        _checkLifeOfFork(_blk("B_N"));
    }

    /// @dev Catalog C-N-11. D-N-RULES (POSTPONED until Q-N-LIFT), gap 5 "snapshots".
    function test_postponedAtBNRevertToStateForgetsLaterResults() public {
        if (!_begin(_definedScenarios())) return;
        _checkSnapshots(_blk("B_N"));
    }
}
