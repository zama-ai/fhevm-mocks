// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
import {LocalHostBootstrap} from "../../../pkg/src/_host/_internal/LocalHostBootstrap.sol";
import {_fhevmPrivate, FHEVM_VM_ADDRESS} from "../../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../../pkg/src/_private/LibForkPath.sol";
import {DummyNextBase} from "./DummyNextBase.sol";

interface IFutureStackSigners {
    function getKmsSigners() external view returns (address[] memory);
    function getCoprocessorSigners() external view returns (address[] memory);
}

/// @notice A FUTURE STACK ON A FORK (owner, 2026-12-08). A fork
/// whose stack is classified future is accepted BY DEFAULT, with no opt-in, exactly when the hack applies (the
/// `InputVerifier` swap, the `ProtocolConfig` KMS slots) and the fork-time self-checks 1 to 3 pass; it then gets one
/// warning. Anything else fails loudly, by name. The former experimental flag (`FHEVM_EXPERIMENTAL`,
/// `setExperimental`) is gone. NOT written blind: these tests come with the change.
contract DummyNextFutureStackTest is DummyNextBase {
    bytes32 private constant LOG_STRING = keccak256("log(string)");

    /// @dev With no setting at all, a fork at B_N is accepted, wrapped, and the chain's verifiers answer with the
    /// library's signers: the hack applied.
    function test_aFutureStackIsAcceptedByDefaultWithTheLibrarySigners() public {
        if (!_beginBare(_sDumOnly())) return;
        _enterWrapped(_blk("B_N"));
        assertTrue(_isWrapper(entry.fhevmExecutor), "the executor is not wrapped");
        assertTrue(_isWrapper(_readAddress(entry.fhevmExecutor, "getHCULimitAddress()")), "HCULimit is not wrapped");
        assertEq(
            IFutureStackSigners(entry.kmsVerifier).getKmsSigners(),
            LocalHostBootstrap.kmsSigners(),
            "the KMS signers are not the library's"
        );
        assertEq(
            IFutureStackSigners(entry.inputVerifier).getCoprocessorSigners(),
            LocalHostBootstrap.coprocessorSigners(),
            "the coprocessor signers are not the library's"
        );
    }

    /// @dev An accepted future stack emits exactly one warning: it names the newer contract and both versions, says
    /// that the self-check passed, and no longer names the former flag.
    function test_anAcceptedFutureStackWarnsOnceThatTheSelfCheckPassed() public {
        if (!_beginBare(_sDumOnly())) return;
        vm.recordLogs();
        _enterWrapped(_blk("B_N"));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 warnings;
        string memory text;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != FHEVM_VM_ADDRESS || logs[i].topics.length == 0) continue;
            if (logs[i].topics[0] != LOG_STRING) continue;
            string memory candidate = abi.decode(logs[i].data, (string));
            if (_has(bytes(candidate), "FUTURE PROTOCOL")) {
                warnings++;
                text = candidate;
            }
        }
        assertEq(warnings, 1, "not exactly one warning");
        assertTrue(_has(bytes(text), "FHEVMExecutor v0.7.0"), "the warning does not name the newer version");
        assertTrue(_has(bytes(text), "FHEVMExecutor v0.6.0"), "the warning does not name the vendored version");
        assertTrue(_has(bytes(text), "self-check passed"), "the warning does not say that the self-check passed");
        assertFalse(_has(bytes(text), "FHEVM_EXPERIMENTAL"), "the warning names the former flag");
    }

    /// @dev A self-check that fails refuses the fork by name: here the chain's `KMSVerifier` accepts every proof, so
    /// check 1 sees it accept the library's proof for another value.
    function test_aFutureStackIsRefusedByNameWhenTheSelfCheckFails() public {
        if (!_beginBare(_sDumOnly())) return;
        vm.mockCall(
            entry.kmsVerifier,
            abi.encodeWithSignature("verifyDecryptionEIP712KMSSignatures(bytes32[],bytes,bytes)"),
            abi.encode(true)
        );
        bytes memory err = _forkReverts(_blk("B_N"));
        // FR-15: the refusal is a `FUTURE PROTOCOL REFUSED` box (an `Error(string)`) that names the failed step.
        // forge-lint: disable-next-line(unsafe-typecast)
        assertEq(bytes4(err), bytes4(0x08c379a0), "not a message"); // the selector: the first 4 bytes, on purpose
        assertTrue(_has(err, "FUTURE PROTOCOL REFUSED"), "not the refusal box");
        assertTrue(_has(err, "CheckKmsAcceptedAnAlteredValue"), "not check 1");
    }

    /// @dev The twin: at B_F (every version in range) the future path does not run: no warning, and the default
    /// mechanism (swap) runs.
    function test_aSupportedStackDoesNotTakeTheFuturePath() public {
        if (!_beginBare(_sDumOnly())) return;
        // The engine's own decision is under test: the rehearsal run must not force the newer-stack path here.
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        vm.recordLogs();
        _enterWrapped(_blk("B_F"));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != FHEVM_VM_ADDRESS || logs[i].topics.length == 0) continue;
            if (logs[i].topics[0] != LOG_STRING) continue;
            assertFalse(_has(logs[i].data, "FUTURE PROTOCOL"), "a supported stack got the warning");
        }
        assertFalse(_isWrapper(entry.fhevmExecutor), "a supported stack was wrapped without being asked");
    }

    /// @dev The former switch is gone from the library: a call to `setExperimental(bool)` finds no function.
    function test_theExperimentalSwitchIsGone() public {
        (bool ok,) = FHEVM_VM_ADDRESS.call(abi.encodeWithSignature("setExperimental(bool)", true));
        assertFalse(ok, "setExperimental(bool) still exists");
    }

    // -- Helpers ---------------------------------------------------------------------------------------------------

    function _forkReverts(uint256 b) private returns (bytes memory err) {
        _requireAllowedBlock(b);
        StdFhevmChains.FhevmChain memory e = _entry();
        try fhevm.createSelectFork(e, b) returns (uint256) {
            fail();
        } catch (bytes memory reason) {
            err = reason;
        }
    }

    function _has(bytes memory haystack, string memory needle) private pure returns (bool) {
        bytes memory n = bytes(needle);
        if (n.length == 0 || haystack.length < n.length) return n.length == 0;
        for (uint256 i = 0; i <= haystack.length - n.length; i++) {
            bool same = true;
            for (uint256 j = 0; j < n.length; j++) {
                if (haystack[i + j] != n[j]) {
                    same = false;
                    break;
                }
            }
            if (same) return true;
        }
        return false;
    }
}
