// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice Blind test of row D-N-BEFORE-D of table D-N (DUMMY-NEXT-PLAN.md), Postponed until Q-N-STANDIN.
contract DummyNextBeforeDTest is DummyNextBase {
    /// @dev Catalog C-B-01. D-N-BEFORE-D (POSTPONED until Q-N-STANDIN), any scenario, b = D0 (b <= D0): the entry's
    /// addresses hold no code, so `fhevm.createSelectFork(entry, D0)` is refused by name, row `mismatch`
    /// (R-FF-ENTRY-MATCH, R-FF-REFUSE-BY-NAME; FT-FORGE-MISMATCH, rank must have). Observed as a revert with
    /// non-empty revert data (WRAPPER-API.md, "Refusals"); the message text is not promised.
    function test_postponedForkAtD0IsRefusedWithNonEmptyRevertData() public {
        if (!_begin(_anyScenario())) return;
        uint256 d0 = _blk("D0");
        _preflight(d0);
        assertEq(entry.fhevmExecutor.code.length, 0, "D-N-BEFORE-D: the executor already holds code at D0");
        StdFhevmChains.FhevmChain memory e = _entry();
        try fhevm.createSelectFork(e, d0) returns (uint256) {
            assertTrue(false, "D-N-BEFORE-D: a fork at D0 was not refused");
        } catch (bytes memory err) {
            emit log_named_bytes("D-N-BEFORE-D refusal", err);
            assertGt(err.length, 0, "R-FF-REFUSE-BY-NAME: refusal with empty revert data");
        }
    }
}
