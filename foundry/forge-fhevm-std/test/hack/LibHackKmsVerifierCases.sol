// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibHack} from "../../pkg/src/_private/LibHack.sol";

/// The `KMSVerifier` functions that v14 and the next generation share, by name and signature.
interface IKmsVerifier {
    function eip712Domain()
        external
        view
        returns (
            bytes1 fields,
            string memory name,
            string memory version,
            uint256 chainId,
            address verifyingContract,
            bytes32 salt,
            uint256[] memory extensions
        );
    function getCurrentKmsContextId() external view returns (uint256);
    function getKmsSigners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    function isSigner(address account) external view returns (bool);
    function getSignersForKmsContext(uint256 kmsContextId) external view returns (address[] memory);
    function getContextSignersAndThresholdFromExtraData(bytes calldata extraData)
        external
        view
        returns (address[] memory signers, uint256 threshold);
    // The name of the host function: the selector depends on it.
    // forge-lint: disable-next-line(mixed-case-function)
    function verifyDecryptionEIP712KMSSignatures(
        bytes32[] memory handlesList,
        bytes memory decryptedResult,
        bytes memory decryptionProof
    ) external returns (bool);
}

/**
 * THE KMS HALF, END TO END: after LibHack writes the library's KMS signers into `ProtocolConfig` storage, the
 * chain's own `KMSVerifier` accepts a public decryption proof that those signers sign, and refuses one that they
 * do not. This is check 1 of the fork-time self-check (`LibHackCheck`), without fork or wrapper.
 *
 * The proof is built here from the EIP-712 definition, independently of the library's decryption code:
 * `numSigners (1 byte) ‖ signatures (65 bytes each, r ‖ s ‖ v) ‖ extraData`, with `extraData = 0x01 ‖ contextId`
 * (version 1, 33 bytes), signing `PublicDecryptVerification(bytes32[] ctHandles,bytes decryptedResult,
 * bytes extraData)` under the `KMSVerifier`'s cross-chain domain.
 */
abstract contract LibHackKmsVerifierCases is TestFhevm {
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant PUBLIC_DECRYPT_TYPEHASH =
        keccak256("PublicDecryptVerification(bytes32[] ctHandles,bytes decryptedResult,bytes extraData)");

    uint256 internal constant SIGNER_COUNT = 3;
    uint256 internal constant THRESHOLD = 2;

    function _kmsVerifier() internal view virtual returns (address);
    function _protocolConfig() internal view virtual returns (address);

    address[] internal signers;
    uint256[] internal keys;
    address[] internal chainSigners;

    /// Hacks the signers in, before each case: three fresh keys, threshold 2.
    function _hack() internal returns (uint256 contextId) {
        chainSigners = IKmsVerifier(_kmsVerifier()).getKmsSigners();
        for (uint256 i = 0; i < SIGNER_COUNT; i++) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("libhack-kms-", vm.toString(i)));
            signers.push(a);
            keys.push(k);
        }
        contextId = LibHack.setKmsSigners(_protocolConfig(), signers, THRESHOLD, THRESHOLD);
    }

    // -- What KMSVerifier reads -------------------------------------------------------------------------------

    function test_kmsVerifierReadsTheNewSignersAndThreshold() public {
        IKmsVerifier kv = IKmsVerifier(_kmsVerifier());
        uint256 contextBefore = kv.getCurrentKmsContextId();
        uint256 c = _hack();

        assertEq(c, contextBefore, "the context stays the chain's");
        assertEq(kv.getCurrentKmsContextId(), c, "getCurrentKmsContextId");
        _assertSigners(kv.getKmsSigners(), signers);
        _assertSigners(kv.getSignersForKmsContext(c), signers);
        assertEq(kv.getThreshold(), THRESHOLD, "getThreshold");
        (address[] memory fromExtra, uint256 thresholdFromExtra) =
            kv.getContextSignersAndThresholdFromExtraData(_extraData(c));
        _assertSigners(fromExtra, signers);
        assertEq(thresholdFromExtra, THRESHOLD, "threshold from extraData");
        for (uint256 i = 0; i < SIGNER_COUNT; i++) {
            assertTrue(kv.isSigner(signers[i]), "isSigner(new)");
        }
        for (uint256 i = 0; i < chainSigners.length; i++) {
            assertFalse(kv.isSigner(chainSigners[i]), "isSigner(chain's)");
        }
    }

    // -- What KMSVerifier accepts and refuses -----------------------------------------------------------------

    /// A proof signed by `THRESHOLD` of the new signers verifies.
    function test_aProofSignedByTheNewSignersVerifies() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);

        bytes memory proof = _proof(_sign(c, handles, result, _keys(0, 1)), c);

        assertTrue(IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, result, proof));
    }

    /// Every new signer counts, not only the first ones.
    function test_anyThresholdSizedSubsetVerifies() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);

        bytes memory proof = _proof(_sign(c, handles, result, _keys(2, 0)), c);

        assertTrue(IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, result, proof));
    }

    /// One signature short of the threshold is refused.
    function test_oneSignatureShortIsRefused() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);
        uint256[] memory one = new uint256[](1);
        one[0] = keys[0];

        bytes memory proof = _proof(_sign(c, handles, result, one), c);

        vm.expectRevert(abi.encodeWithSignature("KMSSignatureThresholdNotReached(uint256)", uint256(1)));
        IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, result, proof);
    }

    /// A key that is not a signer, placed first so that it is examined before the threshold is reached, is
    /// refused by its address.
    function test_aKeyThatIsNotASignerIsRefused() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);
        (address stranger, uint256 strangerKey) = makeAddrAndKey("libhack-kms-stranger");
        uint256[] memory signing = new uint256[](2);
        signing[0] = strangerKey;
        signing[1] = keys[0];

        bytes memory proof = _proof(_sign(c, handles, result, signing), c);

        vm.expectRevert(abi.encodeWithSignature("KMSInvalidSigner(address)", stranger));
        IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, result, proof);
    }

    /// The proof is bound to the value: the same proof with another result recovers other addresses.
    function test_theSameProofWithAnotherValueIsRefused() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);
        bytes memory proof = _proof(_sign(c, handles, result, _keys(0, 1)), c);

        (, bytes memory other) = _decryption(43);
        vm.expectPartialRevert(bytes4(keccak256("KMSInvalidSigner(address)")));
        IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, other, proof);
    }

    /// The new signers serve only the context written: a proof that they sign for another context (here `c + 1`,
    /// which the chain does not have) is refused by that context's number.
    function test_aProofNamingAnotherContextIsRefused() public {
        uint256 c = _hack();
        (bytes32[] memory handles, bytes memory result) = _decryption(42);

        bytes memory proof = _proof(_sign(c + 1, handles, result, _keys(0, 1)), c + 1);

        vm.expectRevert(abi.encodeWithSignature("InvalidKmsContext(uint256)", c + 1));
        IKmsVerifier(_kmsVerifier()).verifyDecryptionEIP712KMSSignatures(handles, result, proof);
    }

    // -- Proof building -----------------------------------------------------------------------------------------

    function _decryption(uint256 value) internal pure returns (bytes32[] memory handles, bytes memory result) {
        handles = new bytes32[](1);
        handles[0] = keccak256("libhack-handle");
        result = abi.encode(value);
    }

    function _keys(uint256 first, uint256 second) internal view returns (uint256[] memory out) {
        out = new uint256[](2);
        out[0] = keys[first];
        out[1] = keys[second];
    }

    function _extraData(uint256 c) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(1), bytes32(c));
    }

    function _sign(uint256 c, bytes32[] memory handles, bytes memory result, uint256[] memory signingKeys)
        internal
        view
        returns (bytes memory signatures)
    {
        bytes32 digest = _digest(handles, result, _extraData(c));
        for (uint256 i = 0; i < signingKeys.length; i++) {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(signingKeys[i], digest);
            signatures = abi.encodePacked(signatures, r, s, v);
        }
    }

    function _proof(bytes memory signatures, uint256 c) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(signatures.length / 65), signatures, _extraData(c));
    }

    function _digest(bytes32[] memory handles, bytes memory result, bytes memory extraData)
        internal
        view
        returns (bytes32)
    {
        (, string memory name, string memory version, uint256 chainId, address verifyingContract,,) =
            IKmsVerifier(_kmsVerifier()).eip712Domain();
        bytes32 domainSeparator = keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), chainId, verifyingContract)
        );
        bytes32 structHash = keccak256(
            abi.encode(
                PUBLIC_DECRYPT_TYPEHASH,
                keccak256(abi.encodePacked(handles)),
                keccak256(result),
                keccak256(abi.encodePacked(extraData))
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function _assertSigners(address[] memory actual, address[] memory expected) internal pure {
        assertEq(actual.length, expected.length, "signer count");
        for (uint256 i = 0; i < expected.length; i++) {
            assertEq(actual[i], expected[i], "signer");
        }
    }
}
