// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {FhevmHCUMeter} from "../../../pkg/src/IFhevm.sol";
import {_fhevmPrivate} from "../../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../../pkg/src/_private/LibForkPath.sol";
import {FHEVM_TESTNET_GROUP} from "../../../pkg/src/StdFhevmChains.sol";
import {ForkBlocks} from "../../shared/ForkBlocks.sol";
import {DummyNextBase, IDummyNextDApp} from "./DummyNextBase.sol";

/// @notice What one call gave, in one mode (fix proposal FP-8 step 2). Every field but `gas` is compared
/// between the two modes (R-WRAP-ISO; revert data included since PD-REVERT-DATA closed, owner 2026-12-07); `gas` is
/// reported (out of R-WRAP-ISO, measured for comparison).
struct Outcome {
    string label;
    bool ok;
    bytes revertData;
    /// @dev The handle the call produced: its return value, or the caller's stored handle for a call that returns
    /// nothing. Zero when the call reverted.
    bytes32 result;
    bool hasPlaintext;
    uint256 plaintext;
    /// @dev `getHCU(result)`: the reading the stack keeps for that handle.
    uint256 hcu;
    /// @dev `lastHCU()` right after the call; the meter is reset before it, so this is the call alone.
    uint256 txHcu;
    uint256 maxHandleHcu;
    /// @dev keccak256(emitter, topic0) of each host or dApp event, in order. Empty for a reverted call: its events
    /// do not exist on a chain, though `vm.recordLogs` records those emitted before the revert (and the two modes
    /// can revert at different points of the same call).
    bytes32[] events;
    /// @dev Gas of the call alone (`gasleft()` around it).
    uint256 gas;
}

/// @notice FP-8: the record of a scenario, and the scenarios, shared by the per-mode runs (step 2) and the
/// side-by-side comparison (steps 3 and 4). NOT written blind.
abstract contract WrapIsoBase is DummyNextBase {
    uint32 internal constant ISO_SCALAR = 5;

    /// @dev Runs `data` on the dApp as `caller` on the active fork and records what it gave.
    function _record(string memory label, address caller, bytes memory data, bool readStored)
        internal
        returns (Outcome memory o)
    {
        o = _recordAt(address(dApp), label, caller, data);
        if (o.ok && o.result == bytes32(0) && readStored) {
            o.result = euint32ToBytes32(caller);
            _readResult(o);
        }
    }

    /// @dev Runs `data` on `target` as `caller` on the active fork and records what it gave. The result is the
    /// first word returned, when there is one.
    function _recordAt(address target, string memory label, address caller, bytes memory data)
        internal
        returns (Outcome memory o)
    {
        (, address[] memory hosts) = _hostNamesAndAddresses();
        o.label = label;
        resetHCU();
        vm.recordLogs();
        vm.prank(caller);
        uint256 before = gasleft();
        (bool ok, bytes memory ret) = target.call(data);
        o.gas = before - gasleft();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        if (ok) o.events = _eventsAt(logs, hosts, target);
        o.ok = ok;
        if (!ok) {
            o.revertData = ret;
        } else if (ret.length >= 32) {
            o.result = abi.decode(ret, (bytes32));
        }
        FhevmHCUMeter memory meter = lastHCU();
        o.txHcu = meter.transaction;
        o.maxHandleHcu = meter.maxHandle;
        _readResult(o);
    }

    function _readResult(Outcome memory o) internal {
        if (o.result == bytes32(0)) return;
        try _fhevmPrivate.tryPlaintextOf(o.result) returns (bool exists, uint256 clear) {
            o.hasPlaintext = exists;
            o.plaintext = clear;
        } catch {}
        o.hcu = _fhevmPrivate.hcuOf(o.result);
    }

    /// @dev keccak256(emitter, topic0) of each event of a host contract, of the dummy dApp or of `target`.
    function _eventsAt(Vm.Log[] memory logs, address[] memory hosts, address target)
        internal
        view
        returns (bytes32[] memory out)
    {
        bytes32[] memory tmp = new bytes32[](logs.length);
        uint256 n;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != target && !_isHostOrDApp(logs[i].emitter, hosts)) continue;
            bytes32 topic0 = logs[i].topics.length > 0 ? logs[i].topics[0] : bytes32(0);
            tmp[n++] = keccak256(abi.encode(logs[i].emitter, topic0));
        }
        out = new bytes32[](n);
        for (uint256 j; j < n; ++j) {
            out[j] = tmp[j];
        }
    }

    function euint32ToBytes32(address account) internal view returns (bytes32 h) {
        h = bytes32(abi.encode(dApp.getEuint32Of(account)));
    }

    /// @dev FP-8 step 3: two forks of block `b`, the first prepared by wrapping, the second by swapping. Each fork
    /// reads the mode once, at its first selection, so the setter is set just before each `selectFork`. Leaves the
    /// wrapped fork active.
    /// @dev The chain and block a suite that deploys its own dApp runs on: B_F of the stand-in. A subclass for a
    /// live chain overrides it with `_sepoliaTarget` (FP-8 step 7). `live` is false when the test was skipped.
    function _isoTarget() internal virtual returns (bool live, uint256 b) {
        if (!_beginBare(_anyScenario())) return (false, 0);
        return (true, _blk("B_F"));
    }

    /// @dev FP-8 step 7: the Sepolia `testnet` entry at `SEPOLIA_FORK_BLOCK`, or a recent block. Skipped without an
    /// RPC URL for sepolia. Both modes preparing the fork shows every host contract is in F's range: out of it,
    /// swapping is refused by the version gate.
    function _sepoliaTarget() internal returns (bool live, uint256 b) {
        if (!ForkBlocks.enabled("sepolia")) {
            vm.skip(true, "no RPC URL for sepolia or FHEVM_SKIP_RPC_TESTS set");
            return (false, 0);
        }
        entry = ForkBlocks.withPrivateRpc(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), "sepolia");
        b = ForkBlocks.pinnedOrRecent(entry.rpcUrl, "SEPOLIA_FORK_BLOCK");
        emit log_named_uint("sepolia block", b);
        live = true;
    }

    function _twoForks(uint256 b) internal returns (uint256 wrapId, uint256 swapId) {
        // R-N-NODE-READONLY guards the stand-in only.
        if (bytes(manifest).length != 0) _requireAllowedBlock(b);
        wrapId = fhevm.createFork(_entry(), b);
        swapId = fhevm.createFork(_entry(), b);
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.NEWER);
        fhevm.selectFork(wrapId);
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        fhevm.selectFork(swapId);
        fhevm.selectFork(wrapId);
    }

    /// @dev The first scenario: a trivial encryption, a scalar addition on it, an encrypted input added to it, and
    /// an operation on a handle made before the fork (refused). Runs on the active, prepared fork; the input is
    /// encrypted there, through the SDK path of its mode.
    function _scenarioBasic() internal returns (Outcome[] memory r) {
        address alice = makeAddr("isoAlice");
        (externalEuint32 input, bytes memory proof) = encryptUint32(SCALAR_X, address(dApp), alice);
        r = _scenarioBasicWith(input, proof);
    }

    /// @dev The same scenario with a given encrypted input.
    function _scenarioBasicWith(externalEuint32 input, bytes memory proof) internal returns (Outcome[] memory r) {
        r = new Outcome[](4);
        address alice = makeAddr("isoAlice");
        r[0] =
            _record("setClearEuint32", alice, abi.encodeCall(IDummyNextDApp.setClearEuint32, (VALUE_A, false)), false);
        r[1] = _record(
            "addScalarEuint32", alice, abi.encodeCall(IDummyNextDApp.addScalarEuint32, (ISO_SCALAR, false)), true
        );
        r[2] = _record(
            "addEuint32 (encrypted input)",
            alice,
            abi.encodeCall(IDummyNextDApp.addEuint32, (input, proof, SCALAR_X, false)),
            true
        );
        r[3] = _record(
            "addScalarEuint32 on seedF (unknown)",
            seedF,
            abi.encodeCall(IDummyNextDApp.addScalarEuint32, (ISO_SCALAR, false)),
            true
        );
    }

    // -- FP-8 step 4: the comparison ------------------------------------------------------------------------

    /// @dev The first difference between the two records under R-WRAP-ISO, named (scenario, call, label, field,
    /// both values); empty when there is none. Revert data and gas are not compared (see `_reportRevertData`,
    /// `_reportGas`).
    function _firstDifference(string memory scenario, Outcome[] memory w, Outcome[] memory s)
        internal
        pure
        returns (string memory)
    {
        if (w.length != s.length) {
            return string.concat(scenario, ": ", vm.toString(w.length), " calls wrapped, ", vm.toString(s.length));
        }
        for (uint256 i; i < w.length; ++i) {
            string memory at = string.concat(scenario, " call ", vm.toString(i), " (", w[i].label, "): ");
            if (w[i].ok != s[i].ok) return string.concat(at, "ok ", _b(w[i].ok), " / ", _b(s[i].ok));
            if (keccak256(w[i].revertData) != keccak256(s[i].revertData)) {
                return
                    string.concat(at, "revertData ", vm.toString(w[i].revertData), " / ", vm.toString(s[i].revertData));
            }
            if (w[i].result != s[i].result) {
                return string.concat(at, "result ", vm.toString(w[i].result), " / ", vm.toString(s[i].result));
            }
            if (w[i].hasPlaintext != s[i].hasPlaintext) {
                return string.concat(at, "hasPlaintext ", _b(w[i].hasPlaintext), " / ", _b(s[i].hasPlaintext));
            }
            if (w[i].plaintext != s[i].plaintext) {
                return string.concat(at, "plaintext ", _u(w[i].plaintext, s[i].plaintext));
            }
            if (w[i].hcu != s[i].hcu) return string.concat(at, "hcu ", _u(w[i].hcu, s[i].hcu));
            if (w[i].txHcu != s[i].txHcu) return string.concat(at, "txHcu ", _u(w[i].txHcu, s[i].txHcu));
            if (w[i].maxHandleHcu != s[i].maxHandleHcu) {
                return string.concat(at, "maxHandleHcu ", _u(w[i].maxHandleHcu, s[i].maxHandleHcu));
            }
            if (w[i].events.length != s[i].events.length) {
                return string.concat(at, "events ", _u(w[i].events.length, s[i].events.length));
            }
            for (uint256 k; k < w[i].events.length; ++k) {
                if (w[i].events[k] != s[i].events[k]) {
                    return string.concat(at, "event ", vm.toString(k), " (emitter, topic0) differs");
                }
            }
        }
        return "";
    }

    /// @dev Gas, out of R-WRAP-ISO: reported per call and in total, never failed.
    function _reportGas(string memory scenario, Outcome[] memory w, Outcome[] memory s) internal {
        uint256 tw;
        uint256 ts;
        for (uint256 i; i < w.length && i < s.length; ++i) {
            tw += w[i].gas;
            ts += s[i].gas;
            emit log_string(string.concat(
                    "GAS ", scenario, " call ", vm.toString(i), " (", w[i].label, "): ", _gas(w[i].gas, s[i].gas)
                ));
        }
        emit log_string(string.concat("GAS ", scenario, " total: ", _gas(tw, ts)));
    }

    /// @dev R-WRAP-ISO on one scenario: fails on the first difference, reports gas.
    function _assertIso(string memory scenario, Outcome[] memory w, Outcome[] memory s) internal {
        _reportGas(scenario, w, s);
        string memory diff = _firstDifference(scenario, w, s);
        if (bytes(diff).length != 0) fail(string.concat("R-WRAP-ISO: ", diff));
    }

    function _b(bool v) private pure returns (string memory) {
        return v ? "true" : "false";
    }

    function _u(uint256 a, uint256 b) private pure returns (string memory) {
        return string.concat(vm.toString(a), " / ", vm.toString(b));
    }

    function _gas(uint256 w, uint256 s) private pure returns (string memory) {
        string memory delta = w >= s ? string.concat("+", vm.toString(w - s)) : string.concat("-", vm.toString(s - w));
        return string.concat("wrap ", vm.toString(w), ", swap ", vm.toString(s), ", wrap-swap ", delta);
    }

    function _logOutcome(string memory mode, Outcome memory o) internal {
        emit log_string(string.concat("[", mode, "] ", o.label));
        emit log_named_string("  ok", o.ok ? "true" : "false");
        if (!o.ok) emit log_named_bytes("  revertData", o.revertData);
        emit log_named_bytes32("  result", o.result);
        emit log_named_string("  hasPlaintext", o.hasPlaintext ? "true" : "false");
        emit log_named_uint("  plaintext", o.plaintext);
        emit log_named_uint("  hcu", o.hcu);
        emit log_named_uint("  txHcu", o.txHcu);
        emit log_named_uint("  maxHandleHcu", o.maxHandleHcu);
        emit log_named_uint("  events", o.events.length);
        emit log_named_uint("  gas", o.gas);
    }
}
