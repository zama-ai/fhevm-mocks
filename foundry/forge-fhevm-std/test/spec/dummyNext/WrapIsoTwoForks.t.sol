// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {_fhevmPrivate} from "../../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../../pkg/src/_private/LibForkPath.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 3: both modes in one test, on two forks of B_F. NOT written blind.
contract WrapIsoTwoForksTest is WrapIsoBase {
    /// @dev Each fork is prepared in its own mode, and keeps it across switches.
    function test_twoForksOfOneBlockArePreparedInTheirOwnModes() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        assertTrue(wrapId != swapId, "the two forks are one");
        assertTrue(_isWrapper(entry.fhevmExecutor), "fork A is not wrapped");
        assertFalse(_fhevmPrivate.useCleartextVerifier(), "fork A uses the cleartext verifier");
        fhevm.selectFork(swapId);
        assertFalse(_isWrapper(entry.fhevmExecutor), "fork B is wrapped");
        assertTrue(_fhevmPrivate.useCleartextVerifier(), "fork B does not use the cleartext verifier");
        fhevm.selectFork(wrapId);
        assertTrue(_isWrapper(entry.fhevmExecutor), "fork A lost its wrapping after a switch");
    }

    /// @dev The encrypted-input handle of step 2: the same input, encrypted on each fork through its own SDK path,
    /// and the proof made on the wrapped fork sent to the swapped one. Logs what it finds; asserts only that each
    /// fork accepts its own input and gives the same cleartext.
    function test_sameInputOnBothForks() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        address alice = makeAddr("isoAlice");

        (externalEuint32 inA, bytes memory proofA) = encryptUint32(SCALAR_X, address(dApp), alice);
        fhevm.selectFork(swapId);
        (externalEuint32 inB, bytes memory proofB) = encryptUint32(SCALAR_X, address(dApp), alice);
        emit log_named_bytes32("input handle, wrapped fork", externalEuint32.unwrap(inA));
        emit log_named_bytes32("input handle, swapped fork", externalEuint32.unwrap(inB));
        emit log_named_string(
            "same input handle", externalEuint32.unwrap(inA) == externalEuint32.unwrap(inB) ? "yes" : "no"
        );
        emit log_named_string("same proof", keccak256(proofA) == keccak256(proofB) ? "yes" : "no");
        emit log_named_uint("proof length, wrapped fork", proofA.length);
        emit log_named_uint("proof length, swapped fork", proofB.length);

        fhevm.selectFork(wrapId);
        Outcome[] memory a = _scenarioBasicWith(inA, proofA);
        fhevm.selectFork(swapId);
        Outcome[] memory b = _scenarioBasicWith(inB, proofB);
        for (uint256 i; i < a.length; ++i) {
            _logOutcome("wrap", a[i]);
            _logOutcome("swap", b[i]);
        }
        assertTrue(a[2].ok && b[2].ok, "a fork refused its own input");
        assertEq(a[2].plaintext, b[2].plaintext, "the two forks give different cleartexts for the same input");

        // The wrapped fork's proof on a fresh swapped fork: is a production-path proof accepted by the swapped
        // CleartextInputVerifier, and which handle does it give?
        uint256 swap2 = fhevm.createFork(_entry(), _blk("B_F"));
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        fhevm.selectFork(swap2);
        Outcome[] memory c = _scenarioBasicWith(inA, proofA);
        _logOutcome("swap, wrapped fork's proof", c[2]);
        emit log_named_string("same result handle as the wrapped fork", c[2].result == a[2].result ? "yes" : "no");
    }
}
