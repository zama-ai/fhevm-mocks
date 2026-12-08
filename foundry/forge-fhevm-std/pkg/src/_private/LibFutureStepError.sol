// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {LibForgeFhevmSigners} from "../_host/LibForgeFhevmSigners.sol";
import {LibKmsVerifier} from "../_host/shared/LibKmsVerifier.sol";
import {LibForkWrapper} from "./LibForkWrapper.sol";
import {LibHack} from "./LibHack.sol";
import {LibHackCheck} from "./LibHackCheck.sol";

/**
 * @title LibFutureStepError
 * @notice Names the error a step of the newer-stack path failed with (`FhevmVm._prepareFutureStack`), for the
 *         `FUTURE PROTOCOL REFUSED` box (FR-15).
 *
 * @dev EVERY ERROR OF `LibForkWrapper`, `LibHack` AND `LibHackCheck` IS IN THE TABLE: a test reads their `error`
 *      declarations from the sources (`test_everyErrorTheLibrariesDeclareIsNamed`), so a new one is named here.
 *
 * @dev FORGE-FHEVM-STD ONLY, in `_private/`.
 */
library LibFutureStepError {
    /// @dev `Error(string)`, the selector of a `require` or `revert` with a message.
    bytes4 private constant ERROR_STRING = 0x08c379a0;

    /// @notice The name of the error a step of the newer-stack path reverted with, so the box needs no decoding;
    ///         a message, quoted.
    function nameOf(bytes memory reason) internal pure returns (string memory) {
        if (reason.length < 4) return "a revert with no error";
        // forge-lint: disable-next-line(unsafe-typecast)
        bytes4 s = bytes4(reason); // the selector: the first 4 bytes, on purpose
        if (s == ERROR_STRING) return _message(reason);
        // The library's own encryption and decryption paths, which the self-check runs.
        if (s == LibForgeFhevmSigners.UnknownKmsSigner.selector) return "UnknownKmsSigner";
        if (s == LibForgeFhevmSigners.UnknownCoprocessorSigner.selector) return "UnknownCoprocessorSigner";
        if (s == LibKmsVerifier.CleartextErrorUserNotAuthorizedForDecrypt.selector) {
            return "CleartextErrorUserNotAuthorizedForDecrypt";
        }
        if (s == LibForkWrapper.ForkWrapperDeployFailed.selector) return "ForkWrapperDeployFailed";
        if (s == LibHack.HackNoCode.selector) return "HackNoCode";
        if (s == LibHack.HackSwapDeploymentFailed.selector) return "HackSwapDeploymentFailed";
        if (s == LibHack.HackEmptySigners.selector) return "HackEmptySigners";
        if (s == LibHack.HackTooManySigners.selector) return "HackTooManySigners";
        if (s == LibHack.HackNullSigner.selector) return "HackNullSigner";
        if (s == LibHack.HackDuplicateSigner.selector) return "HackDuplicateSigner";
        if (s == LibHack.HackRequestedThresholdOutOfRange.selector) return "HackRequestedThresholdOutOfRange";
        if (s == LibHack.HackKmsContextNotActive.selector) return "HackKmsContextNotActive";
        if (s == LibHack.HackKmsContextHasNoNodes.selector) return "HackKmsContextHasNoNodes";
        if (s == LibHack.HackKmsContextDestroyed.selector) return "HackKmsContextDestroyed";
        if (s == LibHack.HackKmsSignerListOutOfRange.selector) return "HackKmsSignerListOutOfRange";
        if (s == LibHack.HackKmsSignerNotFlagged.selector) return "HackKmsSignerNotFlagged";
        if (s == LibHack.HackKmsThresholdOutOfRange.selector) return "HackKmsThresholdOutOfRange";
        if (s == LibHack.HackSlotReadBackMismatch.selector) return "HackSlotReadBackMismatch";
        if (s == LibHackCheck.CheckKmsProofRefused.selector) return "CheckKmsProofRefused";
        if (s == LibHackCheck.CheckKmsAcceptedAnAlteredValue.selector) return "CheckKmsAcceptedAnAlteredValue";
        if (s == LibHackCheck.CheckInputRefused.selector) return "CheckInputRefused";
        if (s == LibHackCheck.CheckInputReturnedAnotherHandle.selector) return "CheckInputReturnedAnotherHandle";
        if (s == LibHackCheck.CheckInputAcceptedForAnotherUser.selector) return "CheckInputAcceptedForAnotherUser";
        if (s == LibHackCheck.CheckAclPaused.selector) return "CheckAclPaused";
        if (s == LibHackCheck.CheckOperationRefused.selector) return "CheckOperationRefused";
        if (s == LibHackCheck.CheckNoHcuReading.selector) return "CheckNoHcuReading";
        if (s == LibHackCheck.CheckUserDecryptGaveAnotherValue.selector) return "CheckUserDecryptGaveAnotherValue";
        if (s == LibHackCheck.CheckPublicDecryptGaveAnotherValue.selector) return "CheckPublicDecryptGaveAnotherValue";
        if (s == LibHackCheck.CheckKmsRefusedTheSum.selector) return "CheckKmsRefusedTheSum";
        if (s == LibHackCheck.CheckKmsAcceptedAnotherSum.selector) return "CheckKmsAcceptedAnotherSum";
        if (s == LibHackCheck.CheckAclAllowsAnUnauthorizedUser.selector) return "CheckAclAllowsAnUnauthorizedUser";
        return "an error this release does not name";
    }

    /// @dev The message of an `Error(string)`, quoted, read with every bound checked: a malformed one is said so
    ///      rather than reverting, which would lose the box.
    function _message(bytes memory reason) private pure returns (string memory) {
        // selector, offset, length, then the bytes
        if (reason.length < 68) return "a malformed message";
        uint256 offset;
        uint256 length;
        assembly {
            offset := mload(add(reason, 36))
            length := mload(add(reason, 68))
        }
        if (offset != 32 || length > reason.length - 68) return "a malformed message";
        // One line of the box: the first non-empty line of the message (a step can raise a box of its own); the
        // whole message is on the box's revert data line.
        uint256 start = 68;
        uint256 end = 68 + length;
        while (start < end && reason[start] == "\n") start++;
        uint256 stop = start;
        while (stop < end && reason[stop] != "\n") stop++;
        bytes memory text = new bytes(stop - start);
        for (uint256 i = 0; i < text.length; i++) {
            text[i] = reason[start + i];
        }
        return string.concat("\"", string(text), "\"");
    }
}
