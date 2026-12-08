// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice Blind tests of row D-N-AT-F of table D-N (DUMMY-NEXT-PLAN.md), Postponed until Q-N-STANDIN: at B_F (the F
/// range), the checks of R-FF-WRAP, R-FF-OUTCOMES, R-FF-SIGNERS, R-FF-UNKNOWN and the wrapper rules (gap 5), through
/// X-N-MAPPING, hold as on a fork of a live production deployment at F, row `wrap` with H-hat = F (FT-FORGE-FORK-SAME,
/// FT-FORGE-OWN-CODE). Any scenario: on the F range every scenario runs Source(F).
contract DummyNextAtFTest is DummyNextBase {
    /// @dev Catalog C-F-01. D-N-AT-F (POSTPONED until Q-N-STANDIN), row `wrap` (R-FF-WRAP): the fork at B_F is not
    /// refused, the current stack is the entry's, the executor is wrapped, the SDK path is the production one.
    function test_postponedForkAtBFIsPreparedAsWrap() public {
        if (!_begin(_anyScenario())) return;
        _checkPreparedAsWrap(_blk("B_F"));
    }

    /// @dev Catalog C-F-02. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "which proxies" and "fresh contracts":
    /// IS_WRAPPER() at the executor and the HCULimit; their slots hold a new address with code on the wrapped fork
    /// and none on the raw fork; the wrapper is not persistent.
    function test_postponedAtBFOnlyExecutorAndHcuLimitAreWrapped() public {
        if (!_begin(_anyScenario())) return;
        _checkWrapsExecutorAndHcuLimit(_blk("B_F"));
    }

    /// @dev Catalog C-F-03. D-N-AT-F (POSTPONED until Q-N-STANDIN), R-FF-WRAP and gap 5 "delegation": no host
    /// contract's code is replaced, the other proxies keep their implementation slot, IMPLEMENTATION() returns the
    /// deployed implementation.
    function test_postponedAtBFNoHostCodeIsReplaced() public {
        if (!_begin(_anyScenario())) return;
        // The newer-stack path swaps the InputVerifier, as at B_N (owner,
        // 2026-12-08). The swap path replaces implementations by design, so this check has no swap twin.
        _checkNoHostCodeReplaced(_blk("B_F"), true);
    }

    /// @dev Catalog C-F-04. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "footprint" and "static call": owner(),
    /// getPauserSetAddress(), getHCULimitAddress() and getVersion() of every host contract equal the raw fork's.
    function test_postponedAtBFHostReadingsEqualTheRawFork() public {
        if (!_begin(_anyScenario())) return;
        _checkFootprint(_blk("B_F"));
    }

    /// @dev Catalog C-F-05. D-N-AT-F (POSTPONED until Q-N-STANDIN), R-FF-OUTCOMES item 1: `setClearEuint32` by a
    /// fresh account has the raw fork's success and host/dApp events; its handle has the cleartext of the meaning.
    function test_postponedAtBFSetClearHasTheRawForkOutcome() public {
        if (!_begin(_anyScenario())) return;
        _checkOutcomeAndEventsMatchRaw(_blk("B_F"));
    }

    /// @dev Catalog C-F-06. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "self-test", "HCU readings" and "recording",
    /// R-FF-OUTCOMES item 3: zero meter after preparation, meter above zero right after a call, the trivial
    /// encryption's result has its cleartext and an HCU reading above zero.
    function test_postponedAtBFResultIsRecordedWithHcu() public {
        if (!_begin(_anyScenario())) return;
        _checkRecordingAndHcu(_blk("B_F"));
    }

    /// @dev Catalog C-F-07. D-N-AT-F (POSTPONED until Q-N-STANDIN), input recipe of gap 13, R-FF-OUTCOMES items 2
    /// and 3, R-FF-SIGNERS: an input forge-fhevm-std encrypted is accepted and the sum has cleartext u + x.
    function test_postponedAtBFEncryptedInputAddsToStoredValue() public {
        if (!_begin(_anyScenario())) return;
        _checkInputRecipe(_blk("B_F"));
    }

    /// @dev Catalog C-F-08. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "SDK path" (R-WRAP-PRODUCTION-PATH),
    /// R-FF-OUTCOMES item 3: public and user decryption return the recorded cleartext; a user the ACL does not allow
    /// is refused with non-empty revert data.
    function test_postponedAtBFDecryptionReturnsRecordedCleartext() public {
        if (!_begin(_anyScenario())) return;
        _checkDecryptionPath(_blk("B_F"));
    }

    /// @dev Catalog C-F-09. D-N-AT-F (POSTPONED until Q-N-STANDIN), R-FF-UNKNOWN (X-N-MAPPING: the test account of
    /// FHETest is seedF): seedF's stored euint32, made on F before the fork, has no cleartext and an HCU reading of 0;
    /// its public decryption and an addition to it are refused with non-empty revert data.
    function test_postponedAtBFSeedFValueIsRefusedAsUnknown() public {
        if (!_begin(_anyScenario())) return;
        _checkUnknownRefused(_blk("B_F"), seedF);
    }

    /// @dev Catalog C-F-10. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "life of the fork": wrapped slot, recorded
    /// cleartext and HCU reading are kept after a vm.selectFork round trip to the raw fork and after an
    /// fhevm.selectFork round trip.
    function test_postponedAtBFStateIsKeptAcrossSelectForkRoundTrips() public {
        if (!_begin(_anyScenario())) return;
        _checkLifeOfFork(_blk("B_F"));
    }

    /// @dev Catalog C-F-11. D-N-AT-F (POSTPONED until Q-N-STANDIN), gap 5 "snapshots": a result computed after
    /// fhevm.snapshotState() is forgotten after fhevm.revertToState(); a cleartext recorded before stays.
    function test_postponedAtBFRevertToStateForgetsLaterResults() public {
        if (!_begin(_anyScenario())) return;
        _checkSnapshots(_blk("B_F"));
    }
}
