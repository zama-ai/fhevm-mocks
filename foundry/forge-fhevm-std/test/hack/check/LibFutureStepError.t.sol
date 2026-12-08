// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {LibForgeFhevmSigners} from "../../../pkg/src/_host/LibForgeFhevmSigners.sol";
import {LibKmsVerifier} from "../../../pkg/src/_host/shared/LibKmsVerifier.sol";
import {LibFhevmFail} from "../../../pkg/src/_private/LibFhevmFail.sol";
import {LibFutureStepError} from "../../../pkg/src/_private/LibFutureStepError.sol";
import {LibHack} from "../../../pkg/src/_private/LibHack.sol";
import {LibHackCheck} from "../../../pkg/src/_private/LibHackCheck.sol";

/// THE `FUTURE PROTOCOL REFUSED` BOX NAMES THE STEP THAT FAILED (FR-15): the user reads a name, never a selector.
/// A step fails with an error of the newer-stack path's own libraries, with an error of the library's encryption and
/// decryption paths it calls (the chain's signers are not the library's), or with a message.
contract LibFutureStepErrorTest is Test {
    function test_theErrorsOfTheNewerStackPathAreNamed() public pure {
        assertEq(
            LibFutureStepError.nameOf(abi.encodeWithSelector(LibHackCheck.CheckKmsAcceptedAnAlteredValue.selector)),
            "CheckKmsAcceptedAnAlteredValue"
        );
        assertEq(
            LibFutureStepError.nameOf(abi.encodeWithSelector(LibHack.HackKmsContextNotActive.selector, 1, 2)),
            "HackKmsContextNotActive"
        );
    }

    function test_theErrorsOfTheLibrarysEncryptAndDecryptPathsAreNamed() public pure {
        assertEq(
            LibFutureStepError.nameOf(
                abi.encodeWithSelector(LibForgeFhevmSigners.UnknownKmsSigner.selector, address(1))
            ),
            "UnknownKmsSigner"
        );
        assertEq(
            LibFutureStepError.nameOf(
                abi.encodeWithSelector(LibForgeFhevmSigners.UnknownCoprocessorSigner.selector, address(1))
            ),
            "UnknownCoprocessorSigner"
        );
        assertEq(
            LibFutureStepError.nameOf(
                abi.encodeWithSelector(
                    LibKmsVerifier.CleartextErrorUserNotAuthorizedForDecrypt.selector, bytes32(0), address(1)
                )
            ),
            "CleartextErrorUserNotAuthorizedForDecrypt"
        );
    }

    function test_aMessageIsQuoted() public pure {
        assertEq(LibFutureStepError.nameOf(abi.encodeWithSignature("Error(string)", "not allowed")), "\"not allowed\"");
    }

    /// A message of several lines (a box raised inside a step) keeps its first non-empty line: the box around it
    /// stays a box, and the whole message is still on the revert data line.
    function test_aMessageOfSeveralLinesKeepsItsFirstLine() public pure {
        assertEq(
            LibFutureStepError.nameOf(abi.encodeWithSignature("Error(string)", "\n====\n|  first\n|  second\n")),
            "\"====\""
        );
    }

    /// EVERY ERROR OF THE NEWER-STACK PATH'S LIBRARIES IS IN THE TABLE: each `error` the three sources declare, read
    /// from the files, so an error added later fails here until it is named.
    function test_everyErrorTheLibrariesDeclareIsNamed() public view {
        string[3] memory files = [
            "pkg/src/_private/LibHack.sol", "pkg/src/_private/LibHackCheck.sol", "pkg/src/_private/LibForkWrapper.sol"
        ];
        uint256 seen;
        for (uint256 f = 0; f < files.length; f++) {
            string[] memory lines = vm.split(vm.readFile(files[f]), "\n");
            for (uint256 i = 0; i < lines.length; i++) {
                string memory line = vm.trim(lines[i]);
                if (!_startsWith(line, "error ")) continue;
                (string memory name, string memory signature) = _signatureOf(line);
                bytes memory selector = abi.encodePacked(bytes4(keccak256(bytes(signature))));
                assertEq(LibFutureStepError.nameOf(selector), name, string.concat("not named: ", signature));
                seen++;
            }
        }
        assertGt(seen, 20, "the sources were not read");
    }

    /// `error Name(type a, type b);` -> ("Name", "Name(type,type)").
    function _signatureOf(string memory line) private pure returns (string memory name, string memory signature) {
        string[] memory open = vm.split(vm.replace(line, "error ", ""), "(");
        name = open[0];
        string memory params = vm.split(open[1], ")")[0];
        signature = string.concat(name, "(");
        if (bytes(vm.trim(params)).length != 0) {
            string[] memory parts = vm.split(params, ",");
            for (uint256 i = 0; i < parts.length; i++) {
                string memory typeName = vm.split(vm.trim(parts[i]), " ")[0];
                signature = string.concat(signature, i == 0 ? "" : ",", typeName);
            }
        }
        signature = string.concat(signature, ")");
    }

    function _startsWith(string memory text, string memory prefix) private pure returns (bool) {
        bytes memory t = bytes(text);
        bytes memory p = bytes(prefix);
        if (t.length < p.length) return false;
        for (uint256 i = 0; i < p.length; i++) {
            if (t[i] != p[i]) return false;
        }
        return true;
    }

    /// The twins that must not be read as a message: no data, a malformed `Error(string)`, an unknown selector.
    function test_whatCannotBeNamedIsSaidSo() public pure {
        assertEq(LibFutureStepError.nameOf(""), "a revert with no error");
        assertEq(LibFutureStepError.nameOf(abi.encodePacked(bytes4(0x08c379a0), uint256(7))), "a malformed message");
        assertEq(LibFutureStepError.nameOf(abi.encodeWithSignature("Other()")), "an error this release does not name");
    }
}

/// THE BOX SAYS ONLY WHAT IS TRUE OF EVERY STEP: a step "failed". Some steps fail because the chain's code refused,
/// others because the chain accepted too much or because the library refuses the chain's state.
/// In the test build's rehearsal (a supported stack taken down the newer-stack path), nothing is newer: the box says
/// it is a rehearsal instead of an empty list.
contract FutureProtocolRefusedBoxTest is Test {
    function _box(string[] memory newer) private pure returns (string memory) {
        return LibFhevmFail.futureProtocolRefused(
            "testnet", "sepolia", newer, "HackKmsContextNotActive", abi.encodeWithSelector(bytes4(0x12345678))
        );
    }

    function test_theBoxSaysAStepFailed_notWhoRefused() public pure {
        string[] memory newer = new string[](1);
        newer[0] = "FHEVMExecutor v9.0.0  (this release vendors up to v0.14.7)";
        string memory box = _box(newer);
        assertTrue(vm.contains(box, "one of its steps failed: HackKmsContextNotActive"), "the step is not named");
        assertFalse(vm.contains(box, "the chain's code refused"), "the box blames the chain's code");
        assertTrue(vm.contains(box, newer[0]), "the newer contract is not listed");
    }

    function test_aRehearsalHasNoNewerListAndSaysSo() public pure {
        string memory box = _box(new string[](0));
        assertFalse(vm.contains(box, "which is newer:"), "an empty list of newer contracts");
        assertTrue(vm.contains(box, "rehearsal"), "the box does not say it is a rehearsal");
        // The stack is supported: neither the chain nor an upgrade is the answer.
        assertFalse(vm.contains(box, "upgrade @fhevm/forge"), "a rehearsal box tells the user to upgrade");
        assertFalse(vm.contains(box, "protocol disagree"), "a rehearsal box blames the chain's protocol");
    }
}
