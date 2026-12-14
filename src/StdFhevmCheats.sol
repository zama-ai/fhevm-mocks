// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmBase} from "./StdFhevmBase.sol";
import {_fhevmPrivate, FhevmHCUMeter} from "./_private/FhevmVm.sol";
import {
    ebool,
    euint8,
    euint16,
    euint32,
    euint64,
    euint128,
    euint256,
    eaddress,
    externalEbool,
    externalEuint8,
    externalEuint16,
    externalEuint32,
    externalEuint64,
    externalEuint128,
    externalEuint256,
    externalEaddress
} from "encrypted-types/EncryptedTypes.sol";
import {CoprocessorConfig} from "./_host/shared/LibFhevmCoprocessorConfig.sol";
import {FhevmProtocolConfig} from "./IFhevm.sol";
import {FheType} from "./_host/shared/FheType.sol";
import {LibFhevmHandle} from "./_host/shared/LibFhevmHandle.sol";
import {LibFhevmFail} from "./_private/LibFhevmFail.sol";
import {LibForgeFhevmConfig} from "./_host/LibForgeFhevmConfig.sol";

abstract contract StdFhevmCheatsSafe is StdFhevmBase {
    // -- Read coprocessor config ----------------------------------------------

    /// @custom:api cheatsSafe.getCoprocessorConfig
    /// @custom:deprecated cheatsSafe.getFhevmCoprocessorConfigOf
    function getCoprocessorConfig(address contractAddress) internal view returns (CoprocessorConfig memory config) {
        config = LibForgeFhevmConfig.getCoprocessorConfig(contractAddress);
    }

    /// @custom:api cheatsSafe.getFhevmCoprocessorConfigOf
    function getFhevmCoprocessorConfigOf(address contractAddress)
        internal
        view
        returns (FhevmProtocolConfig memory config)
    {
        CoprocessorConfig memory stored = LibForgeFhevmConfig.getCoprocessorConfig(contractAddress);
        config = FhevmProtocolConfig({
            acl: stored.ACLAddress, executor: stored.CoprocessorAddress, kmsVerifier: stored.KMSVerifierAddress
        });
    }

    // -- Get plaintext or revert ----------------------------------------------

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(ebool value) internal unmetered returns (bool clear) {
        clear = _fhevmPrivate.plaintextOf(ebool.unwrap(value)) != 0;
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint8 value) internal unmetered returns (uint8 clear) {
        clear = uint8(_fhevmPrivate.plaintextOf(euint8.unwrap(value)));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint16 value) internal unmetered returns (uint16 clear) {
        clear = uint16(_fhevmPrivate.plaintextOf(euint16.unwrap(value)));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint32 value) internal unmetered returns (uint32 clear) {
        clear = uint32(_fhevmPrivate.plaintextOf(euint32.unwrap(value)));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint64 value) internal unmetered returns (uint64 clear) {
        clear = uint64(_fhevmPrivate.plaintextOf(euint64.unwrap(value)));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint128 value) internal unmetered returns (uint128 clear) {
        clear = uint128(_fhevmPrivate.plaintextOf(euint128.unwrap(value)));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(euint256 value) internal unmetered returns (uint256 clear) {
        clear = _fhevmPrivate.plaintextOf(euint256.unwrap(value));
    }

    /// @custom:api cheatsSafe.plaintextOf
    function plaintextOf(eaddress value) internal unmetered returns (address clear) {
        clear = address(uint160(_fhevmPrivate.plaintextOf(eaddress.unwrap(value))));
    }

    // Byte 21 of a handle the executor computed. `FHEVMExecutor._appendMetadataToPrehandle` writes
    // it on every result; an input handle carries its position in its batch instead, which cannot
    // reach 255.
    uint8 private constant COMPUTED_HANDLE_INDEX = 0xff;

    // -- A raw handle, as the type it says it is ------------------------------
    //
    // A `bytes32` off the chain -- read from a dApp's storage, decoded from an event, pasted from a trace
    // -- is not yet a value this SDK will accept. These turn one into a typed handle, and REFUSE rather
    // than wrap when it is not what the caller asked for.
    //
    // WHAT IS CHECKED, AND WHY EACH. A handle carries its own metadata: an uninitialized one is the zero
    // word, byte 30 is the type the executor minted it for, and bytes 22..29 are the chain it was minted
    // on. Wrapping without looking would hand back a value that reads as a different width, or that names
    // a slot in THIS chain's store belonging to some unrelated handle -- both answer plausibly and wrongly.
    // The chain and zero checks are the cleartext stack's own (`LibFhevmHandle.checkChainId`), so a handle
    // these accept is one the stack will too.

    /// @custom:api cheatsSafe.toEbool
    function toEbool(bytes32 handle) internal view returns (ebool) {
        _requireHandleIs(handle, FheType.Bool, "ebool", true);
        return ebool.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint8
    function toEuint8(bytes32 handle) internal view returns (euint8) {
        _requireHandleIs(handle, FheType.Uint8, "euint8", true);
        return euint8.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint16
    function toEuint16(bytes32 handle) internal view returns (euint16) {
        _requireHandleIs(handle, FheType.Uint16, "euint16", true);
        return euint16.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint32
    function toEuint32(bytes32 handle) internal view returns (euint32) {
        _requireHandleIs(handle, FheType.Uint32, "euint32", true);
        return euint32.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint64
    function toEuint64(bytes32 handle) internal view returns (euint64) {
        _requireHandleIs(handle, FheType.Uint64, "euint64", true);
        return euint64.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint128
    function toEuint128(bytes32 handle) internal view returns (euint128) {
        _requireHandleIs(handle, FheType.Uint128, "euint128", true);
        return euint128.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEuint256
    function toEuint256(bytes32 handle) internal view returns (euint256) {
        _requireHandleIs(handle, FheType.Uint256, "euint256", true);
        return euint256.wrap(handle);
    }

    /// @custom:api cheatsSafe.toEaddress
    function toEaddress(bytes32 handle) internal view returns (eaddress) {
        _requireHandleIs(handle, FheType.Uint160, "eaddress", true);
        return eaddress.wrap(handle);
    }

    // -- A raw handle, as the INPUT it says it is -----------------------------
    //
    // The other kind. An input handle is what `encrypt*` produces and a dApp passes to `FHE.fromExternal`:
    // it was never computed by the executor, so it carries its POSITION in the batch it arrived with where
    // a computed handle carries `0xff`. These wrap one as the `external*` type a dApp's parameter expects.

    /// @custom:api cheatsSafe.toExternalEbool
    function toExternalEbool(bytes32 handle) internal view returns (externalEbool) {
        _requireHandleIs(handle, FheType.Bool, "ebool", false);
        return externalEbool.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint8
    function toExternalEuint8(bytes32 handle) internal view returns (externalEuint8) {
        _requireHandleIs(handle, FheType.Uint8, "euint8", false);
        return externalEuint8.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint16
    function toExternalEuint16(bytes32 handle) internal view returns (externalEuint16) {
        _requireHandleIs(handle, FheType.Uint16, "euint16", false);
        return externalEuint16.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint32
    function toExternalEuint32(bytes32 handle) internal view returns (externalEuint32) {
        _requireHandleIs(handle, FheType.Uint32, "euint32", false);
        return externalEuint32.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint64
    function toExternalEuint64(bytes32 handle) internal view returns (externalEuint64) {
        _requireHandleIs(handle, FheType.Uint64, "euint64", false);
        return externalEuint64.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint128
    function toExternalEuint128(bytes32 handle) internal view returns (externalEuint128) {
        _requireHandleIs(handle, FheType.Uint128, "euint128", false);
        return externalEuint128.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEuint256
    function toExternalEuint256(bytes32 handle) internal view returns (externalEuint256) {
        _requireHandleIs(handle, FheType.Uint256, "euint256", false);
        return externalEuint256.wrap(handle);
    }

    /// @custom:api cheatsSafe.toExternalEaddress
    function toExternalEaddress(bytes32 handle) internal view returns (externalEaddress) {
        _requireHandleIs(handle, FheType.Uint160, "eaddress", false);
        return externalEaddress.wrap(handle);
    }

    // Everything the sixteen share, in the order that makes the message name the FIRST thing wrong:
    // the stack's own acceptance rules, then the type asked for, then the kind. Kind last because a
    // handle of the right type but the wrong kind is the one case where the advice is "use the other
    // family", which only makes sense once the type is known to match.
    function _requireHandleIs(bytes32 handle, FheType wanted, string memory wantedName, bool wantComputed)
        private
        view
    {
        LibFhevmHandle.checkChainId(handle); // zero word, then the chain it was minted on

        FheType actual = LibFhevmHandle.typeOf(handle);
        if (actual != wanted) {
            revert(LibFhevmFail.handleTypeMismatch(handle, wantedName, _typeName(actual)));
        }

        // Byte 21: `0xff` on everything the executor computes, a batch position (0..254) on an input.
        uint8 index = LibFhevmHandle.indexOf(handle);
        if (wantComputed != (index == COMPUTED_HANDLE_INDEX)) {
            revert(LibFhevmFail.handleWrongKind(handle, wantComputed, index));
        }
    }

    // The encrypted type a handle's byte 30 names, for the message. Only the types these
    // conversions produce are spelled out; anything else is reported by its enum position, which
    // is what a reader would look up anyway.
    function _typeName(FheType fheType) private pure returns (string memory) {
        if (fheType == FheType.Bool) return "ebool";
        if (fheType == FheType.Uint8) return "euint8";
        if (fheType == FheType.Uint16) return "euint16";
        if (fheType == FheType.Uint32) return "euint32";
        if (fheType == FheType.Uint64) return "euint64";
        if (fheType == FheType.Uint128) return "euint128";
        if (fheType == FheType.Uint160) return "eaddress";
        if (fheType == FheType.Uint256) return "euint256";
        return string.concat("FheType(", fvm.toString(bytes32(uint256(uint8(fheType)))), ")");
    }

    // -- Has plaintext? -------------------------------------------------------

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(ebool value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(ebool.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint8 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint8.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint16 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint16.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint32 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint32.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint64 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint64.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint128 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint128.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(euint256 value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(euint256.unwrap(value));
    }

    /// @custom:api cheatsSafe.hasPlaintext
    function hasPlaintext(eaddress value) internal unmetered returns (bool) {
        return _fhevmPrivate.hasPlaintext(eaddress.unwrap(value));
    }

    // -- Try plaintext of -----------------------------------------------------

    // forge-lint: disable-start(unsafe-typecast)
    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(ebool value) internal unmetered returns (bool exists, bool clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(ebool.unwrap(value));
        exists = found;
        clear = word != 0;
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint8 value) internal unmetered returns (bool exists, uint8 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint8.unwrap(value));
        exists = found;
        clear = uint8(word);
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint16 value) internal unmetered returns (bool exists, uint16 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint16.unwrap(value));
        exists = found;
        clear = uint16(word);
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint32 value) internal unmetered returns (bool exists, uint32 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint32.unwrap(value));
        exists = found;
        clear = uint32(word);
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint64 value) internal unmetered returns (bool exists, uint64 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint64.unwrap(value));
        exists = found;
        clear = uint64(word);
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint128 value) internal unmetered returns (bool exists, uint128 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint128.unwrap(value));
        exists = found;
        clear = uint128(word);
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(euint256 value) internal unmetered returns (bool exists, uint256 clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(euint256.unwrap(value));
        exists = found;
        clear = word;
    }

    /// @custom:api cheatsSafe.tryPlaintextOf
    function tryPlaintextOf(eaddress value) internal unmetered returns (bool exists, address clear) {
        (bool found, uint256 word) = _fhevmPrivate.tryPlaintextOf(eaddress.unwrap(value));
        exists = found;
        clear = address(uint160(word));
    }

    // forge-lint: disable-end(unsafe-typecast)

    // -- forkUnknown ----------------------------------------------------------

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(ebool value, bool clear) internal unmetered {
        _fhevmPrivate.seedCleartext(ebool.unwrap(value), clear ? 1 : 0);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint8 value, uint8 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint8.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint16 value, uint16 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint16.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint32 value, uint32 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint32.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint64 value, uint64 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint64.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint128 value, uint128 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint128.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(euint256 value, uint256 clear) internal unmetered {
        _fhevmPrivate.seedCleartext(euint256.unwrap(value), clear);
    }

    /// @custom:api cheatsSafe.forkUnknown
    function forkUnknown(eaddress value, address clear) internal unmetered {
        _fhevmPrivate.seedCleartext(eaddress.unwrap(value), uint256(uint160(clear)));
    }

    // THE INVERSE OF `forkUnknown`, and overloads work here where they could not for the defaults:
    // these key on the handle, so the type is never ambiguous. After it, the handle is unknown again and
    // the TYPE's policy answers for it -- a fixed value, a derived one, or a refusal.
    //
    // NOT FOR A HANDLE THIS STACK COMPUTED. The store is consulted first, then the HCU meter: forgetting
    // something this stack minted reports `CleartextErrorUnrecordedResult` rather than falling through
    // to the policy, because the stack made that value and losing it is a fault, not a question. These
    // are for the handles a fork inherited, which is what `forkUnknown` is for too.
    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(ebool value) internal unmetered {
        _fhevmPrivate.unsetCleartext(ebool.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint8 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint8.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint16 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint16.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint32 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint32.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint64 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint64.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint128 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint128.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(euint256 value) internal unmetered {
        _fhevmPrivate.unsetCleartext(euint256.unwrap(value));
    }

    /// @custom:api cheatsSafe.resetForkUnknown
    function resetForkUnknown(eaddress value) internal unmetered {
        _fhevmPrivate.unsetCleartext(eaddress.unwrap(value));
    }

    // ONE PER TYPE, and named for it, because a default is a property OF a type. The single
    // `forkUnknownDefault(value)` this replaces set the default for every type the number happened to
    // fit and silently skipped the rest, so `forkUnknownDefault(1000)` left `ebool` and `euint8` still
    // refusing and the failure surfaced far away. Overloads cannot do the job either: with no handle to
    // key on, `forkUnknownDefault(5)` is ambiguous between the integer widths and will not compile.
    /// @custom:api cheatsSafe.forkUnknownDefaultEbool
    function forkUnknownDefaultEbool(bool clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Bool), clear ? 1 : 0);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint8
    function forkUnknownDefaultEuint8(uint8 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint8), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint16
    function forkUnknownDefaultEuint16(uint16 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint16), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint32
    function forkUnknownDefaultEuint32(uint32 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint32), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint64
    function forkUnknownDefaultEuint64(uint64 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint64), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint128
    function forkUnknownDefaultEuint128(uint128 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint128), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEuint256
    function forkUnknownDefaultEuint256(uint256 clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint256), clear);
    }

    /// @custom:api cheatsSafe.forkUnknownDefaultEaddress
    function forkUnknownDefaultEaddress(address clear) internal unmetered {
        _fhevmPrivate.useFixedUnknownHandle(uint8(FheType.Uint160), uint256(uint160(clear)));
    }

    // BACK TO REFUSING, one type at a time -- the third policy, and the only way back to where every
    // type starts. Named for the state it leaves behind rather than for what it undoes, because a
    // reader should not have to know whether the type was answering a fixed value or a derived one:
    // both clear to the same place, and `Revert` is that place.
    //
    // IT CLEARS THE POLICY, NOT THE STORE. A value stated with `forkUnknown(value, clear)` still wins,
    // and a handle this stack minted but failed to record still reports itself -- both are settled
    // before any policy is consulted.
    /// @custom:api cheatsSafe.forkUnknownRefuseEbool
    function forkUnknownRefuseEbool() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Bool));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint8
    function forkUnknownRefuseEuint8() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint8));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint16
    function forkUnknownRefuseEuint16() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint16));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint32
    function forkUnknownRefuseEuint32() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint32));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint64
    function forkUnknownRefuseEuint64() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint64));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint128
    function forkUnknownRefuseEuint128() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint128));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEuint256
    function forkUnknownRefuseEuint256() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint256));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuseEaddress
    function forkUnknownRefuseEaddress() internal unmetered {
        _fhevmPrivate.clearUnknownHandlePolicy(uint8(FheType.Uint160));
    }

    /// @custom:api cheatsSafe.forkUnknownRefuse
    function forkUnknownRefuse() internal unmetered {
        _fhevmPrivate.clearAllUnknownHandlePolicies();
    }

    /// @custom:api cheatsSafe.forkUnknownDeterministic
    function forkUnknownDeterministic() internal unmetered {
        _fhevmPrivate.useDeterministicUnknownHandles();
    }

    // -- What did this value cost? --------------------------------------------
    //
    // `getHCU(value)` is what one handle cost when this stack computed it -- a per-handle reading that
    // outlives its transaction, where `lastHCU()` is the running total the host contract keeps transiently
    // and drops at the end of one. So a test may price a single value after the fact, without resetting
    // the meter around the call that made it.
    //
    // ZERO MEANS "NOT FROM HERE", never "free": every metered operation costs something, so the absence
    // of a reading marks a handle this stack inherited from the chain it forked rather than computed. On
    // a fork that is the useful question -- it separates what the test produced from what was already
    // there.

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(ebool value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(ebool.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint8 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint8.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint16 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint16.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint32 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint32.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint64 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint64.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint128 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint128.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(euint256 value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(euint256.unwrap(value));
    }

    /// @custom:api cheatsSafe.getHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCU(eaddress value) internal unmetered returns (uint256) {
        return _fhevmPrivate.hcuOf(eaddress.unwrap(value));
    }

    // -- HCU limit ------------------------------------------------------------

    /// @custom:api cheatsSafe.disableHCUDepthLimit
    // forge-lint: disable-next-line(mixed-case-function)
    function disableHCUDepthLimit() internal unmetered {
        _fhevmPrivate.disableHCUDepthLimit();
    }

    /// @custom:api cheatsSafe.disableHCULimits
    // forge-lint: disable-next-line(mixed-case-function)
    function disableHCULimits() internal unmetered {
        _fhevmPrivate.disableHCULimits();
    }

    // A forge test is ONE transaction, so the meter clears once and then accumulates across the
    // test's later calls. Reset, call, then `lastHCU()`.
    /// @custom:api cheatsSafe.resetHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function resetHCU() internal unmetered {
        _fhevmPrivate.resetHCU();
    }

    // Reads the stack this library deployed; a stack from anywhere else, and every real network,
    // keeps no meter and is refused by name. A forge test is ONE transaction, so the readings clear
    // once and then accumulate across its later calls: `resetHCU()` first to measure a single one.
    /// @custom:api cheatsSafe.lastHCU
    // forge-lint: disable-next-line(mixed-case-function)
    function lastHCU() internal unmetered returns (FhevmHCUMeter memory) {
        return _fhevmPrivate.lastHCU();
    }
}
