// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 4: R-WRAP-ISO compared field by field, on two forks of B_F. NOT written blind.
contract WrapIsoCompareTest is WrapIsoBase {
    /// @dev The basic scenario on both forks, with one encrypted input made once and sent to both (encryption is
    /// randomised per call, step 3): no difference.
    function test_basicScenarioIsTheSameInBothModes() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        (externalEuint32 input, bytes memory proof) = encryptUint32(SCALAR_X, address(dApp), makeAddr("isoAlice"));
        fhevm.selectFork(wrapId);
        Outcome[] memory w = _scenarioBasicWith(input, proof);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _scenarioBasicWith(input, proof);
        _assertIso("basic", w, s);
    }

    /// @dev The comparison sees a difference: the same scenario with a different encrypted input on the swapped
    /// fork is named at the call and the field that differ.
    function test_aPlantedDifferenceIsNamed() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        address alice = makeAddr("isoAlice");
        (externalEuint32 input, bytes memory proof) = encryptUint32(SCALAR_X, address(dApp), alice);
        (externalEuint32 other, bytes memory otherProof) = encryptUint32(SCALAR_X + 1, address(dApp), alice);
        fhevm.selectFork(wrapId);
        Outcome[] memory w = _scenarioBasicWith(input, proof);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _scenarioBasicWith(other, otherProof);
        string memory diff = _firstDifference("planted", w, s);
        emit log_named_string("first difference", diff);
        assertEq(
            keccak256(bytes(diff)),
            keccak256(
                bytes(
                    string.concat(
                        "planted call 2 (addEuint32 (encrypted input)): result ",
                        vm.toString(w[2].result),
                        " / ",
                        vm.toString(s[2].result)
                    )
                )
            ),
            "the planted difference is not named at call 2, field result"
        );
    }

    /// @dev Revert data is part of R-WRAP-ISO (owner, 2026-12-07, PD-REVERT-DATA closed): a refusal with other
    /// revert data in one mode is named at its call, field revertData.
    function test_aPlantedRevertDataDifferenceIsNamed() public {
        if (!_beginBare(_anyScenario())) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(_blk("B_F"));
        (externalEuint32 input, bytes memory proof) = encryptUint32(SCALAR_X, address(dApp), makeAddr("isoAlice"));
        fhevm.selectFork(wrapId);
        Outcome[] memory w = _scenarioBasicWith(input, proof);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _scenarioBasicWith(input, proof);
        assertFalse(s[3].ok, "call 3 is expected to be a refusal");
        s[3].revertData = bytes.concat(s[3].revertData, hex"00");
        string memory diff = _firstDifference("planted", w, s);
        emit log_named_string("first difference", diff);
        assertEq(
            diff,
            string.concat(
                "planted call 3 (addScalarEuint32 on seedF (unknown)): revertData ",
                vm.toString(w[3].revertData),
                " / ",
                vm.toString(s[3].revertData)
            ),
            "the planted revert data difference is not named at call 3"
        );
    }
}
