// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
import {_fhevmPrivate} from "../../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../../pkg/src/_private/LibForkPath.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";
import {IDummyNextDApp} from "./DummyNextBase.sol";

/// @notice FP-8 step 8, the twin of R-WRAP-ISO at B_N, where the chain runs a newer protocol. The engine alone decides
/// the way (owner, 2026-12-08): a newer stack takes the newer-stack path whatever the test build's setting, so
/// pinning the engine's way and pinning the rehearsal give the same fork. The fork is prepared and forwards `fheDum`,
/// an operation F does not know, without recording it. (Before 2026-12-08 a test could ask for a swap here, which was
/// refused; that switch is gone.) NOT written blind.
contract WrapIsoTwinNTest is WrapIsoBase {
    function test_atBNTheEngineTakesTheNewerStackPathWhateverTheTestPins() public {
        if (!_beginBare(_definedScenarios())) return;
        uint256 bN = _blk("B_N");
        _requireAllowedBlock(bN);

        Outcome[] memory engine = new Outcome[](1);
        Outcome[] memory newer = new Outcome[](1);
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        engine[0] = _prepare(bN);
        assertTrue(engine[0].ok, "the engine did not prepare a fork of a newer protocol");
        assertTrue(_isWrapper(_entry().fhevmExecutor), "the engine did not wrap a newer protocol");
        _checkDumForwarded();

        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.NEWER);
        newer[0] = _prepare(bN);
        assertTrue(newer[0].ok, "the rehearsal did not prepare a fork of a newer protocol");

        assertEq(_firstDifference("twin B_N", newer, engine), "", "the two settings prepared different forks");
    }

    function _prepare(uint256 b) private returns (Outcome memory o) {
        o.label = "prepare the fork";
        StdFhevmChains.FhevmChain memory e = _entry();
        try fhevm.createSelectFork(e, b) returns (uint256) {
            o.ok = true;
        } catch (bytes memory reason) {
            o.revertData = reason;
        }
    }

    function _checkDumForwarded() private {
        bytes4 selector = bytes4(vm.parseJsonBytes(manifest, ".scenarioParameters.dumSelector.value"));
        Outcome memory dum = _recordAt(
            address(dApp),
            "dumEuint32",
            makeAddr("isoTwinCaller"),
            abi.encodeCall(IDummyNextDApp.dumEuint32, (DUM_A, DUM_B, selector))
        );
        _logOutcome("twin wrap", dum);
        assertTrue(dum.ok, "fheDum was not forwarded");
        assertNotEq(dum.result, bytes32(0), "fheDum returned no handle");
        assertFalse(dum.hasPlaintext, "fheDum's result was recorded: F does not know the operation");
    }
}
