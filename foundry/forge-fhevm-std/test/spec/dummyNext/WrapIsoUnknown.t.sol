// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32} from "encrypted-types/EncryptedTypes.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";
import {IDummyNextDApp} from "./DummyNextBase.sol";

/// @notice FP-8 step 5, batches 5e and 5f on two forks of B_F. 5e: an operation on a handle made before the fork
/// (seedF's stored euint32) under each unknown-handle policy, each from one snapshot. 5f: a snapshot and revert,
/// then a round trip to the other fork, read through the store. The records live in memory: a revert of state also
/// reverts this contract's storage. NOT written blind.
contract WrapIsoUnknownTest is WrapIsoBase {
    uint32 private constant DEFAULT_VALUE = 77;
    uint32 private constant EXPLICIT_VALUE = 123;

    // -- 5e: unknown-handle policies -------------------------------------------------------------------------------

    function test_unknownHandlePoliciesAreTheSameInBothModes() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        Outcome[] memory w = _policies();
        fhevm.selectFork(swapId);
        Outcome[] memory s = _policies();
        fhevm.selectFork(wrapId);
        emit log_named_uint("calls compared", w.length);
        require(!w[0].ok, "refuse: the operation on an unknown handle succeeded");
        require(w[1].ok && w[1].hasPlaintext, "deterministic: no recorded result");
        require(w[2].ok && w[2].plaintext == DEFAULT_VALUE + ISO_SCALAR, "default: not the default value");
        require(w[3].ok && w[3].plaintext == EXPLICIT_VALUE + ISO_SCALAR, "explicit: not the value given");
        _assertIso("unknown policies", w, s);
    }

    function _policies() private returns (Outcome[] memory r) {
        r = new Outcome[](4);
        for (uint256 p; p < 4; ++p) {
            uint256 snapshot = fhevm.snapshotState();
            string memory name;
            if (p == 0) {
                forkUnknownRefuse();
                name = "refuse";
            } else if (p == 1) {
                forkUnknownDeterministic();
                name = "deterministic";
            } else if (p == 2) {
                forkUnknownDefaultEuint32(DEFAULT_VALUE);
                name = "default 77";
            } else {
                forkUnknown(dApp.getEuint32Of(seedF), EXPLICIT_VALUE);
                name = "explicit 123";
            }
            r[p] = _record(
                string.concat(name, ": addScalar on seedF"),
                seedF,
                abi.encodeCall(IDummyNextDApp.addScalarEuint32, (ISO_SCALAR, false)),
                true
            );
            assertTrue(fhevm.revertToState(snapshot), "revertToState failed");
        }
    }

    // -- 5f: snapshot and revert, fork round trip ------------------------------------------------------------------

    function test_snapshotsAndForkSwitchesAreTheSameInBothModes() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        Outcome[] memory w = _lifeOfFork(wrapId, swapId);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _lifeOfFork(swapId, wrapId);
        emit log_named_uint("calls compared", w.length);
        require(w[0].ok && w[0].plaintext == VALUE_A, "setClear");
        require(w[1].ok && w[1].plaintext == VALUE_A + ISO_SCALAR, "addScalar after the snapshot");
        require(!w[2].hasPlaintext, "after revert: the later result is still recorded");
        require(w[3].result == w[0].result && w[3].plaintext == VALUE_A, "after revert: the stored handle is not back");
        require(w[4].hasPlaintext && w[4].plaintext == VALUE_A, "after the round trip: cleartext lost");
        require(w[5].ok && w[5].result == w[1].result, "addScalar again: not the same handle");
        _assertIso("life of the fork", w, s);
    }

    function _lifeOfFork(uint256 thisId, uint256 otherId) private returns (Outcome[] memory r) {
        r = new Outcome[](6);
        address caller = makeAddr("isoLifeCaller");
        bytes memory add = abi.encodeCall(IDummyNextDApp.addScalarEuint32, (ISO_SCALAR, false));
        r[0] = _record(
            "setClear(VALUE_A)", caller, abi.encodeCall(IDummyNextDApp.setClearEuint32, (VALUE_A, false)), true
        );
        uint256 snapshot = fhevm.snapshotState();
        r[1] = _record("addScalar after the snapshot", caller, add, true);
        assertTrue(fhevm.revertToState(snapshot), "revertToState failed");
        r[2] = _state("after revert: the later result", r[1].result);
        r[3] = _state("after revert: the stored handle", euint32.unwrap(dApp.getEuint32Of(caller)));
        fhevm.selectFork(otherId);
        fhevm.selectFork(thisId);
        r[4] = _state("after the round trip: the stored handle", euint32.unwrap(dApp.getEuint32Of(caller)));
        r[5] = _record("addScalar again", caller, add, true);
    }

    /// @dev What the store says about `handle`, as an outcome with no call.
    function _state(string memory label, bytes32 handle) private returns (Outcome memory o) {
        o.label = label;
        o.ok = true;
        o.result = handle;
        _readResult(o);
    }
}
