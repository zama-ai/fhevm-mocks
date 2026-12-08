// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Plaintexts, SignedDecryptionPermit, TransportKeypair} from "../../pkg/src/TestFhevm.sol";
import {
    ebool,
    euint8,
    euint16,
    euint32,
    euint64,
    euint128,
    euint256,
    eaddress
} from "encrypted-types/EncryptedTypes.sol";
import {SpecBase} from "./SpecBase.sol";
import {SpecDapp} from "./contracts/SpecDapp.sol";

/// Spec cases M-062 – M-067 (catalog section 4): decryption in R_mem, test level `unit`.
/// [R-SDK-PROOFS]: a decryption proof forge-fhevm-std builds is accepted by `FHE.checkSignatures`.
/// [R-DECRYPT]: IF a decryption returns THEN it returns the recorded cleartext. A decryption that reverts is not a
/// failure here ([C-4], M-068: no rule says when it reverts).
contract SpecDecryptionTest is SpecBase {
    SpecDapp internal dapp;

    function setUp() public override {
        super.setUp();
        dapp = _specDeployDapp();
    }

    // =================================================================== M-062: decryptPublicWithSignatures, typed

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (ebool)
    function test_publicDecryptWithSignaturesEbool_proofAcceptedAndClearIsRecorded() public {
        _specPubSigBool(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint8)
    function test_publicDecryptWithSignaturesEuint8_proofAcceptedAndClearIsRecorded() public {
        _specPubSig8(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint16)
    function test_publicDecryptWithSignaturesEuint16_proofAcceptedAndClearIsRecorded() public {
        _specPubSig16(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint32)
    function test_publicDecryptWithSignaturesEuint32_proofAcceptedAndClearIsRecorded() public {
        _specPubSig32(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint64)
    function test_publicDecryptWithSignaturesEuint64_proofAcceptedAndClearIsRecorded() public {
        _specPubSig64(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint128)
    function test_publicDecryptWithSignaturesEuint128_proofAcceptedAndClearIsRecorded() public {
        _specPubSig128(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (euint256)
    function test_publicDecryptWithSignaturesEuint256_proofAcceptedAndClearIsRecorded() public {
        _specPubSig256(dapp);
    }

    // M-062 — [R-SDK-PROOFS], [R-DECRYPT], C5 (eaddress)
    function test_publicDecryptWithSignaturesEaddress_proofAcceptedAndClearIsRecorded() public {
        _specPubSigAddr(dapp);
    }

    // =================================================================== M-063: WithSignatures, several handles

    function _specPubSigArray(uint256 n) internal {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, n);
        try this.specXDecPubSigArray(hs) returns (Plaintexts memory p, bytes memory proof) {
            // [R-SDK-PROOFS] + API spec (`abiEncoded()` reproduces the signed bytes): a revert here fails the test.
            dapp.checkSigs(hs, p.abiEncoded(), proof);
            _specAssertMixedDecrypted(p, m, n);
        } catch {}
    }

    // M-063 — [R-SDK-PROOFS], [R-DECRYPT] (two mixed handles)
    function test_publicDecryptWithSignaturesTwoHandles_proofAcceptedAndPlaintextsRecorded() public {
        _specPubSigArray(2);
    }

    // M-063 — [R-SDK-PROOFS], [R-DECRYPT] (three mixed handles)
    function test_publicDecryptWithSignaturesThreeHandles_proofAcceptedAndPlaintextsRecorded() public {
        _specPubSigArray(3);
    }

    // M-063 — [R-SDK-PROOFS], [R-DECRYPT] (four mixed handles)
    function test_publicDecryptWithSignaturesFourHandles_proofAcceptedAndPlaintextsRecorded() public {
        _specPubSigArray(4);
    }

    // M-063 — [R-SDK-PROOFS], [R-DECRYPT] (five mixed handles)
    function test_publicDecryptWithSignaturesFiveHandles_proofAcceptedAndPlaintextsRecorded() public {
        _specPubSigArray(5);
    }

    // =================================================================== M-064: decryptPublic, typed

    // M-064 — [R-DECRYPT] (ebool)
    function test_publicDecryptEbool_returnsRecordedCleartext() public {
        ebool h = _specInBool(dapp, true);
        dapp.pubBool(h);
        try this.specXDecPubBool(h) returns (bool clear) {
            assertEq(clear, plaintextOf(h), "ebool");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint8)
    function test_publicDecryptEuint8_returnsRecordedCleartext() public {
        euint8 h = _specIn8(dapp, MIX_U8);
        dapp.pub8(h);
        try this.specXDecPub8(h) returns (uint8 clear) {
            assertEq(clear, plaintextOf(h), "euint8");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint16)
    function test_publicDecryptEuint16_returnsRecordedCleartext() public {
        euint16 h = _specIn16(dapp, MIX_U16);
        dapp.pub16(h);
        try this.specXDecPub16(h) returns (uint16 clear) {
            assertEq(clear, plaintextOf(h), "euint16");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint32)
    function test_publicDecryptEuint32_returnsRecordedCleartext() public {
        euint32 h = _specIn32(dapp, MIX_U32);
        dapp.pub32(h);
        try this.specXDecPub32(h) returns (uint32 clear) {
            assertEq(clear, plaintextOf(h), "euint32");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint64)
    function test_publicDecryptEuint64_returnsRecordedCleartext() public {
        euint64 h = _specIn64(dapp, MIX_U64);
        dapp.pub64(h);
        try this.specXDecPub64(h) returns (uint64 clear) {
            assertEq(clear, plaintextOf(h), "euint64");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint128)
    function test_publicDecryptEuint128_returnsRecordedCleartext() public {
        euint128 h = _specIn128(dapp, MIX_U128);
        dapp.pub128(h);
        try this.specXDecPub128(h) returns (uint128 clear) {
            assertEq(clear, plaintextOf(h), "euint128");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (euint256)
    function test_publicDecryptEuint256_returnsRecordedCleartext() public {
        euint256 h = _specIn256(dapp, MIX_U256);
        dapp.pub256(h);
        try this.specXDecPub256(h) returns (uint256 clear) {
            assertEq(clear, plaintextOf(h), "euint256");
        } catch {}
    }

    // M-064 — [R-DECRYPT] (eaddress)
    function test_publicDecryptEaddress_returnsRecordedCleartext() public {
        eaddress h = _specInAddr(dapp, MIX_ADDR);
        dapp.pubAddr(h);
        try this.specXDecPubAddr(h) returns (address clear) {
            assertEq(clear, plaintextOf(h), "eaddress");
        } catch {}
    }

    // =================================================================== M-065: decryptPublic, several handles

    // M-065 — [R-DECRYPT] (two handles)
    function test_publicDecryptTwoHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 2);
        try this.specXDecPub2(hs[0], hs[1]) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 2);
        } catch {}
    }

    // M-065 — [R-DECRYPT] (three handles)
    function test_publicDecryptThreeHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 3);
        try this.specXDecPub3(hs[0], hs[1], hs[2]) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 3);
        } catch {}
    }

    // M-065 — [R-DECRYPT] (four handles)
    function test_publicDecryptFourHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 4);
        try this.specXDecPub4(hs[0], hs[1], hs[2], hs[3]) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 4);
        } catch {}
    }

    // M-065 — [R-DECRYPT] (five handles)
    function test_publicDecryptFiveHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 5);
        try this.specXDecPub5(hs[0], hs[1], hs[2], hs[3], hs[4]) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 5);
        } catch {}
    }

    // M-065 — [R-DECRYPT] (array form, eight handles)
    function test_publicDecryptArray_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        try this.specXDecryptPublicArray(_specMixedHandles(m, 8)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 8);
        } catch {}
    }

    // M-065 — [R-DECRYPT] (abi-bytes form, eight handles)
    function test_publicDecryptAbiBytes_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes memory encoded = abi.encodePacked(_specMixedHandles(m, 8));
        try this.specXDecPubBytes(encoded) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 8);
        } catch {}
    }

    // =================================================================== M-066: user decrypt, typed, each credential

    /// Credential modes: 0 wallet label; 1 private key; 2 keypair + permit signed with the key; 3 keypair + permit
    /// signed with the wallet label.
    uint8 internal constant MODES = 4;

    function _specPermit(address contractAddress, uint8 mode)
        internal
        returns (TransportKeypair memory kp, SignedDecryptionPermit memory permit)
    {
        kp = generateTransportKeypair();
        address[] memory contracts = new address[](1);
        contracts[0] = contractAddress;
        if (mode == 2) {
            permit = signLegacyDecryptionPermit(specUserKey, kp, contracts, block.timestamp, 1 days);
        } else {
            permit = signLegacyDecryptionPermit(SPEC_USER_LABEL, kp, contracts, block.timestamp, 1 days);
        }
    }

    function specXUserDecBool(ebool h, address contractAddress, uint8 mode) external returns (bool) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec8(euint8 h, address contractAddress, uint8 mode) external returns (uint8) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec16(euint16 h, address contractAddress, uint8 mode) external returns (uint16) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec32(euint32 h, address contractAddress, uint8 mode) external returns (uint32) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec64(euint64 h, address contractAddress, uint8 mode) external returns (uint64) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec128(euint128 h, address contractAddress, uint8 mode) external returns (uint128) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDec256(euint256 h, address contractAddress, uint8 mode) external returns (uint256) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    function specXUserDecAddr(eaddress h, address contractAddress, uint8 mode) external returns (address) {
        if (mode == 0) return decrypt(h, contractAddress, SPEC_USER_LABEL);
        if (mode == 1) return decrypt(h, contractAddress, specUserKey);
        (TransportKeypair memory kp, SignedDecryptionPermit memory permit) = _specPermit(contractAddress, mode);
        return decrypt(h, contractAddress, kp, permit);
    }

    // M-066 — [R-DECRYPT] (ebool, each credential)
    function test_userDecryptEboolEachCredential_returnsRecordedCleartext() public {
        ebool h = _specInBool(dapp, true);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDecBool(h, address(dapp), mode) returns (bool clear) {
                assertEq(clear, plaintextOf(h), "ebool");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint8, each credential)
    function test_userDecryptEuint8EachCredential_returnsRecordedCleartext() public {
        euint8 h = _specIn8(dapp, MIX_U8);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec8(h, address(dapp), mode) returns (uint8 clear) {
                assertEq(clear, plaintextOf(h), "euint8");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint16, each credential)
    function test_userDecryptEuint16EachCredential_returnsRecordedCleartext() public {
        euint16 h = _specIn16(dapp, MIX_U16);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec16(h, address(dapp), mode) returns (uint16 clear) {
                assertEq(clear, plaintextOf(h), "euint16");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint32, each credential)
    function test_userDecryptEuint32EachCredential_returnsRecordedCleartext() public {
        euint32 h = _specIn32(dapp, MIX_U32);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec32(h, address(dapp), mode) returns (uint32 clear) {
                assertEq(clear, plaintextOf(h), "euint32");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint64, each credential)
    function test_userDecryptEuint64EachCredential_returnsRecordedCleartext() public {
        euint64 h = _specIn64(dapp, MIX_U64);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec64(h, address(dapp), mode) returns (uint64 clear) {
                assertEq(clear, plaintextOf(h), "euint64");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint128, each credential)
    function test_userDecryptEuint128EachCredential_returnsRecordedCleartext() public {
        euint128 h = _specIn128(dapp, MIX_U128);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec128(h, address(dapp), mode) returns (uint128 clear) {
                assertEq(clear, plaintextOf(h), "euint128");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (euint256, each credential)
    function test_userDecryptEuint256EachCredential_returnsRecordedCleartext() public {
        euint256 h = _specIn256(dapp, MIX_U256);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDec256(h, address(dapp), mode) returns (uint256 clear) {
                assertEq(clear, plaintextOf(h), "euint256");
            } catch {}
        }
    }

    // M-066 — [R-DECRYPT] (eaddress, each credential)
    function test_userDecryptEaddressEachCredential_returnsRecordedCleartext() public {
        eaddress h = _specInAddr(dapp, MIX_ADDR);
        for (uint8 mode = 0; mode < MODES; mode++) {
            try this.specXUserDecAddr(h, address(dapp), mode) returns (address clear) {
                assertEq(clear, plaintextOf(h), "eaddress");
            } catch {}
        }
    }

    // =================================================================== M-067: user decrypt, several handles

    function specXUserDec2(bytes32 a, bytes32 b, address contractAddress) external returns (Plaintexts memory) {
        return decrypt(a, b, contractAddress, specUserKey);
    }

    function specXUserDec3(bytes32 a, bytes32 b, bytes32 c, address contractAddress)
        external
        returns (Plaintexts memory)
    {
        return decrypt(a, b, c, contractAddress, specUserKey);
    }

    function specXUserDec4(bytes32 a, bytes32 b, bytes32 c, bytes32 e, address contractAddress)
        external
        returns (Plaintexts memory)
    {
        return decrypt(a, b, c, e, contractAddress, specUserKey);
    }

    function specXUserDec5(bytes32 a, bytes32 b, bytes32 c, bytes32 e, bytes32 f, address contractAddress)
        external
        returns (Plaintexts memory)
    {
        return decrypt(a, b, c, e, f, contractAddress, specUserKey);
    }

    function specXUserDecArray(bytes32[] calldata handles, address contractAddress)
        external
        returns (Plaintexts memory)
    {
        return decrypt(handles, contractAddress, specUserKey);
    }

    function specXUserDecBytes(bytes calldata abiEncryptedValues, address contractAddress)
        external
        returns (Plaintexts memory)
    {
        return decrypt(abiEncryptedValues, contractAddress, specUserKey);
    }

    // M-067 — [R-DECRYPT] (user decrypt, two handles)
    function test_userDecryptTwoHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 2);
        try this.specXUserDec2(hs[0], hs[1], address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 2);
        } catch {}
    }

    // M-067 — [R-DECRYPT] (user decrypt, three handles)
    function test_userDecryptThreeHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 3);
        try this.specXUserDec3(hs[0], hs[1], hs[2], address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 3);
        } catch {}
    }

    // M-067 — [R-DECRYPT] (user decrypt, four handles)
    function test_userDecryptFourHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 4);
        try this.specXUserDec4(hs[0], hs[1], hs[2], hs[3], address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 4);
        } catch {}
    }

    // M-067 — [R-DECRYPT] (user decrypt, five handles)
    function test_userDecryptFiveHandles_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes32[] memory hs = _specMixedHandles(m, 5);
        try this.specXUserDec5(hs[0], hs[1], hs[2], hs[3], hs[4], address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 5);
        } catch {}
    }

    // M-067 — [R-DECRYPT] (user decrypt, array form)
    function test_userDecryptArray_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        try this.specXUserDecArray(_specMixedHandles(m, 8), address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 8);
        } catch {}
    }

    // M-067 — [R-DECRYPT] (user decrypt, abi-bytes form)
    function test_userDecryptAbiBytes_returnsRecordedCleartexts() public {
        Mixed memory m = _specMixed(dapp);
        bytes memory encoded = abi.encodePacked(_specMixedHandles(m, 8));
        try this.specXUserDecBytes(encoded, address(dapp)) returns (Plaintexts memory p) {
            _specAssertMixedDecrypted(p, m, 8);
        } catch {}
    }
}
