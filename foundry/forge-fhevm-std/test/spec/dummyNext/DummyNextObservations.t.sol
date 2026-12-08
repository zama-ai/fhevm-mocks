// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {euint32} from "encrypted-types/EncryptedTypes.sol";
import {DummyNextBase, IDummyNextDApp} from "./DummyNextBase.sol";

/// @notice Observation tests (local definition of DUMMY-NEXT-PLAN.md, gap 1) of the OPEN and UNDEFINED rows of table
/// D-N: D-N-S-NEXT, D-N-ROLL, D-N-TWO-FORKS (all "observation, after Q-N-LIFT"), and the OPEN parts of the wrapper
/// rules (gap 5 scope: `lastHCU()` in a later call, `resetHCU()`). Each asserts only the checks it lists (R-N-PREFLIGHT
/// at each block it uses, and for D-N-S-NEXT the raw-fork checks of the paragraph under table D-N), and logs the
/// outcome.
contract DummyNextObservationsTest is DummyNextBase {
    /// @dev Catalog C-O-01. D-N-S-NEXT (observation, after Q-N-LIFT), defined scenarios (all have `adds-operator`).
    /// Checks first, on the raw fork at B_N: R-N-PREFLIGHT (the executor's getVersion() equals public.versions), the
    /// `dumEuint32` call succeeds and the executor emits the new event (public.scenario.addedEvents[0].topic0). Then,
    /// on the wrapped fork, logs: success or revert data of the same call, `hasPlaintext(result)`, `getHCU(result)`,
    /// and the outcome of `addEuint32` on the result. Asserts nothing about the wrapped outcome (UNDEFINED).
    function test_observationNextGenerationCallOnTheWrappedFork() public {
        if (!_begin(_definedScenarios())) return;
        uint256 bN = _blk("B_N");
        _preflight(bN);
        bytes4 selector = bytes4(vm.parseJsonBytes(manifest, ".scenarioParameters.dumSelector.value"));
        address caller = makeAddr("nextGenerationCaller");
        _checkDumOnTheRawFork(caller, selector);
        _enterWrapped(bN);
        bytes memory data = abi.encodeCall(IDummyNextDApp.dumEuint32, (DUM_A, DUM_B, selector));
        vm.prank(caller);
        (bool ok, bytes memory ret) = address(dApp).call(data);
        emit log_named_string("D-N-S-NEXT dumEuint32 on the wrapped fork", ok ? "success" : "revert");
        emit log_named_bytes("D-N-S-NEXT return or revert data", ret);
        if (!ok || ret.length < 32) return;
        _logResult(abi.decode(ret, (bytes32)), caller);
    }

    function _checkDumOnTheRawFork(address caller, bytes4 selector) internal {
        bytes32 topic0 = _bytes32(".scenario.addedEvents[0].topic0");
        bytes memory data = abi.encodeCall(IDummyNextDApp.dumEuint32, (DUM_A, DUM_B, selector));
        vm.recordLogs();
        vm.prank(caller);
        (bool ok,) = address(dApp).call(data);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertTrue(ok, "D-N-S-NEXT check: dumEuint32 fails on the raw fork at B_N");
        assertTrue(_emitted(logs, entry.fhevmExecutor, topic0), "D-N-S-NEXT check: the executor emits no new event");
    }

    function _logResult(bytes32 result, address caller) internal {
        try this.externalHasPlaintext(result) returns (bool recorded) {
            emit log_named_string("D-N-S-NEXT hasPlaintext(result)", recorded ? "true" : "false");
        } catch (bytes memory err) {
            emit log_named_bytes("D-N-S-NEXT hasPlaintext(result) reverted", err);
        }
        try this.externalGetHcu(result) returns (uint256 hcu) {
            emit log_named_uint("D-N-S-NEXT getHCU(result)", hcu);
        } catch (bytes memory err) {
            emit log_named_bytes("D-N-S-NEXT getHCU(result) reverted", err);
        }
        try this.externalAddEuint32As(caller, SCALAR_X) {
            emit log_named_string("D-N-S-NEXT addEuint32 on the result", "success");
        } catch (bytes memory err) {
            emit log_named_bytes("D-N-S-NEXT addEuint32 on the result reverted", err);
        }
    }

    /// @dev Catalog C-O-02. D-N-ROLL (OPEN, observation after Q-N-LIFT), any defined scenario: from a wrapped fork at
    /// B_F, `fhevm.rollFork(U)`. Checks R-N-PREFLIGHT at B_F and at U; logs the roll and what follows.
    function test_observationRollWrappedForkFromBFToU() public {
        if (!_begin(_definedScenarios())) return;
        _observeRoll(_blk("U"));
    }

    /// @dev Catalog C-O-03. D-N-ROLL (OPEN, observation after Q-N-LIFT): the same with `fhevm.rollFork(B_N)`.
    function test_observationRollWrappedForkFromBFToBN() public {
        if (!_begin(_definedScenarios())) return;
        _observeRoll(_blk("B_N"));
    }

    function _observeRoll(uint256 target) internal {
        uint256 bF = _blk("B_F");
        _preflight(bF);
        _preflight(target);
        _enterWrapped(bF);
        address caller = makeAddr("rollCaller");
        vm.prank(caller);
        euint32 h = dApp.setClearEuint32(VALUE_A, false);
        try fhevm.rollFork(target) {
            emit log_named_uint("D-N-ROLL rollFork succeeded, block.number", block.number);
        } catch (bytes memory err) {
            emit log_named_bytes("D-N-ROLL rollFork reverted", err);
            return;
        }
        emit log_named_string("D-N-ROLL executor wrapped after roll", _isWrapper(entry.fhevmExecutor) ? "yes" : "no");
        _logRecorded("D-N-ROLL value recorded before the roll", euint32.unwrap(h));
        bytes memory data = abi.encodeCall(IDummyNextDApp.setClearEuint32, (VALUE_B, false));
        vm.prank(caller);
        (bool ok, bytes memory ret) = address(dApp).call(data);
        emit log_named_string("D-N-ROLL setClearEuint32 after roll", ok ? "success" : "revert");
        if (!ok || ret.length < 32) return;
        _logRecorded("D-N-ROLL value computed after the roll", abi.decode(ret, (bytes32)));
    }

    /// @dev Catalog C-O-04. D-N-TWO-FORKS (UNDEFINED, observation after Q-N-LIFT), any defined scenario: a value
    /// recorded on the wrapped fork at B_F read on the wrapped fork at B_N, and the reverse. Checks R-N-PREFLIGHT at
    /// B_F and B_N; logs `tryPlaintextOf` across the two forks.
    function test_observationValueRecordedOnOneForkReadOnTheOther() public {
        if (!_begin(_definedScenarios())) return;
        uint256 bF = _blk("B_F");
        uint256 bN = _blk("B_N");
        _preflight(bF);
        _preflight(bN);
        uint256 forkF = _enterWrapped(bF);
        address caller = makeAddr("twoForksCaller");
        vm.prank(caller);
        euint32 onF = dApp.setClearEuint32(VALUE_A, false);
        uint256 forkN = _enterWrapped(bN);
        _logRecorded("D-N-TWO-FORKS B_F value read on the B_N fork", euint32.unwrap(onF));
        vm.prank(caller);
        euint32 onN = dApp.setClearEuint32(VALUE_B, false);
        fhevm.selectFork(forkF);
        _logRecorded("D-N-TWO-FORKS B_N value read on the B_F fork", euint32.unwrap(onN));
        emit log_named_uint("D-N-TWO-FORKS fork at B_F", forkF);
        emit log_named_uint("D-N-TWO-FORKS fork at B_N", forkN);
    }

    function _logRecorded(string memory label, bytes32 handle) internal {
        try this.externalTryPlaintextOf(handle) returns (bool exists, uint32 clear) {
            emit log_named_string(label, exists ? "recorded" : "not recorded");
            emit log_named_uint(string.concat(label, ", cleartext (0 when not recorded)"), clear);
        } catch (bytes memory err) {
            emit log_named_bytes(string.concat(label, ", tryPlaintextOf reverted"), err);
        }
    }

    /// @dev Catalog C-O-05. Gap 5, OPEN parts at B_F (D-N-AT-F scope): `lastHCU()` read in a later call than the one
    /// that set it, and `resetHCU()`. Checks R-N-PREFLIGHT at B_F; logs the readings.
    function test_observationHcuOpenPartsAtBF() public {
        if (!_begin(_anyScenario())) return;
        _observeHcuOpenParts(_blk("B_F"));
    }

    /// @dev Catalog C-O-06. Gap 5, OPEN parts at B_N (D-N-RULES scope).
    function test_observationHcuOpenPartsAtBN() public {
        if (!_begin(_definedScenarios())) return;
        _observeHcuOpenParts(_blk("B_N"));
    }
}
