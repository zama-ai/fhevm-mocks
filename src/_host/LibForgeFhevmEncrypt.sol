// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ACL_ADDRESS, INPUT_VERIFIER_ADDRESS} from "./_internal/LocalHostAddresses.sol";
import {ICleartextInputVerifier} from "./_internal/interfaces/ICleartextInputVerifier.sol";
import {IForgeVm, FORGE_VM_ADDRESS} from "./IForgeVm.sol";
import {LibForgeFhevmSigners} from "./LibForgeFhevmSigners.sol";
import {LibInputVerifier} from "./shared/LibInputVerifier.sol";

/**
 * @title CleartextEncrypt
 * @notice Builds the `(handles, inputProof)` pair a dApp's `FHE.fromExternal` expects, for a cleartext
 *         stack standing at the canonical localhost addresses.
 * @dev A `library`, so a forge user reaches it without inheriting anything:
 *
 * ```solidity
 * import {CleartextEncrypt} from "host-contracts-cleartext-forge/CleartextEncrypt.sol";
 *
 * uint8[] memory types = new uint8[](1);
 * uint256[] memory values = new uint256[](1);
 * types[0] = 5; // FheType.Uint64
 * values[0] = 42;
 *
 * (bytes32[] memory handles, bytes memory proof) =
 *     CleartextEncrypt.encrypt(types, values, address(dapp), alice);
 * dapp.submit(handles[0], proof);
 * ```
 *
 * ## This mirrors the js-sdk, not an approximation of it
 *
 * The handle derivation, the packed proof layout and the metadata blob below are ports of the SDK's
 * cleartext path — `buildWithProofPacked`, `_zkProofToInputHandles` and `InputProof`. A handle computed
 * any other way is rejected by `InputVerifier`, so the two must agree byte for byte.
 *
 * ## No ciphertext exists
 *
 * Nothing here encrypts. A cleartext stack reads the plaintexts straight out of the proof's trailing
 * `extraData`, which the real `InputVerifier` treats as opaque bytes folded into the signed EIP-712
 * digest. One region, two readers: the verifier authenticates it, `CleartextArithmetic` reads the values
 * out of it. The "ciphertext" blob is still built, because the handle hashes over it, but it carries the
 * plaintext in the clear.
 *
 * ## Types are `uint8`, not `FheType`
 *
 * A dApp under test imports the FHE library, not these host contracts, so `FheType` is not in its scope.
 * The type id is a single byte of the handle either way, so it is taken as `uint8`. The ids are the
 * ordinals of `FheType` in `pkg/src/contracts/shared/FheType.sol`.
 *
 * ## Handles differ every call
 *
 * The blob carries a random 8-byte nonce per value, drawn with the `randomUint` cheatcode exactly as the
 * SDK draws it with `crypto.getRandomValues`. The handle hashes over that blob, so encrypting the same
 * value twice yields two different handles, which is what the protocol expects.
 */
/**
 * @notice The two addresses an encryption is computed against.
 *
 * @dev BOTH ARE PART OF THE ANSWER, not just of the proof. The ACL address is mixed into the blob hash
 *      and into every handle, so encrypting against the wrong one yields handles the chain will never
 *      recognise — silently, since nothing checks them until the dApp call fails. The input verifier is
 *      what says which signers the proof must carry.
 */
struct EncryptStack {
    address inputVerifier;
    address acl;
    /// @dev Whether `inputVerifier` is a cleartext one that may be ASKED for the proof directly, rather
    ///      than the proof being rebuilt from the coprocessor signer keys this package holds. Decided by
    ///      the caller (forge-fhevm-std's `fhevm.useCleartextVerifier()`): this library does not read the
    ///      environment or probe the chain — it takes the decision as data.
    bool cleartextVerifier;
}

library LibForgeFhevmEncrypt {
    IForgeVm private constant fvm = IForgeVm(FORGE_VM_ADDRESS);

    /// @dev Domain separator over the raw "ciphertext" blob. `FHEVM_HANDLE_RAW_CT_HASH_DOMAIN_SEPARATOR`.
    bytes8 private constant RAW_CT_HASH_DOMAIN = "ZK-w_rct";
    /// @dev Domain separator over the per-index handle hash. `FHEVM_HANDLE_HASH_DOMAIN_SEPARATOR`.
    bytes8 private constant HANDLE_HASH_DOMAIN = "ZK-w_hdl";
    /// @dev The caller's extraData, whose FIRST byte is a format version. `EXTRA_DATA_V0` in the SDK's
    ///      `kms/kmsExtraData-p.ts`: v0 is the version byte alone, v1 adds a 32-byte KMS context id (33
    ///      bytes), v2 adds an epoch id too (65 bytes). `coprocessor/encrypt.ts` hard-codes v0 rather than
    ///      importing the constant, so this mirrors the literal. Covered by the signed digest, which is
    ///      why it is reproduced rather than dropped.
    bytes1 private constant EXTRA_DATA_V0 = 0x00;

    /// @dev The most encrypted bits one input holds: `TFHE_CRS_BITS_CAPACITY` of the relayer SDK, the
    ///      `maxBitLength` of the CRS its proofs are built on.
    uint256 private constant MAX_INPUT_BITS = 2048;

    /// @dev Trailing byte of every handle. `FHEVM_HANDLE_CURRENT_CIPHERTEXT_VERSION`.
    uint8 private constant HANDLE_VERSION = 0;

    /// @notice Returned if an encryption gets a different number of types and values.
    /// @param typeIds The number of types.
    /// @param values The number of values.
    error InputLengthMismatch(uint256 typeIds, uint256 values);

    /// @notice Returned if an encryption gets no value, or more than 254 values: one input holds 1 to 254 values.
    /// @param count The number of values.
    error TooManyInputs(uint256 count);

    /// @notice Returned if the values of one encryption hold more than 2048 bits in total, the most that a real
    ///         client packs into one input.
    /// @param bits The total bit width of the values.
    error TooManyBits(uint256 bits);

    /// @notice Returned if the `abi.encode` of type-value pairs given to an encryption is empty, or is not made of
    ///         whole pairs of two 32-byte words.
    /// @param length The length of the encoded pairs, in bytes.
    error MalformedTypeValuePairs(uint256 length);

    /// @notice Returned if a type-value pair given to an encryption names a type id that does not fit in a `uint8`.
    /// @param typeId The type id of the pair.
    error InvalidFheTypeId(uint256 typeId);

    /**
     * @notice Bundles `values` into external handles plus the proof that authenticates them.
     * @param typeIds One `FheType` ordinal per value.
     * @param values The plaintexts, each already fitting its type's width.
     * @param contractAddress The dApp that will call `FHE.fromExternal`.
     * @param userAddress The account that will call that dApp.
     * @dev Both addresses are bound into the metadata the handle hashes over AND into the signed digest,
     *      so a bundle cannot be replayed by another caller or against another contract.
     *
     *      THIS LIBRARY DOES NOT TOUCH GAS METERING. It stands in for the SDK, so its cost must not
     *      land in a test's gas figure — but the pausing belongs to the caller: `ForgeVmBase.unmetered`
     *      wraps each public entry point and counts depth, and a library that resumed on its own would
     *      re-enable metering in the middle of that scope.
     */
    function encrypt(uint8[] memory typeIds, uint256[] memory values, address contractAddress, address userAddress)
        internal
        view
        returns (bytes32[] memory handles, bytes memory inputProof)
    {
        return encrypt(typeIds, values, contractAddress, userAddress, localStack());
    }

    /// @notice Same, against a named stack — a forked one, whose ACL and input verifier are its own.
    function encrypt(
        uint8[] memory typeIds,
        uint256[] memory values,
        address contractAddress,
        address userAddress,
        EncryptStack memory stack
    ) internal view returns (bytes32[] memory handles, bytes memory inputProof) {
        (handles, inputProof) = _encrypt(typeIds, values, contractAddress, userAddress, stack);
    }

    /// @notice The locally deployed cleartext stack, for a caller that names none.
    function localStack() internal pure returns (EncryptStack memory) {
        return EncryptStack({inputVerifier: INPUT_VERIFIER_ADDRESS, acl: ACL_ADDRESS, cleartextVerifier: true});
    }

    /**
     * @dev The encrypted bits of an input, as the relayer SDK counts them: an `ebool` takes 2, every other
     *      type its width. A type id this stack does not implement counts 0 here: this function measures
     *      the input, it does not judge its types.
     */
    function _encryptedBits(uint8[] memory typeIds) private pure returns (uint256 bits) {
        // The ids are the ordinals of `FheType`, as `uint8` like everywhere in this file: 0 ebool,
        // 2 euint8, 3 euint16, 4 euint32, 5 euint64, 6 euint128, 7 eaddress, 8 euint256.
        for (uint256 i = 0; i < typeIds.length; i++) {
            uint8 id = typeIds[i];
            if (id == 0) bits += 2;
            else if (id == 2) bits += 8;
            else if (id == 3) bits += 16;
            else if (id == 4) bits += 32;
            else if (id == 5) bits += 64;
            else if (id == 6) bits += 128;
            else if (id == 7) bits += 160;
            else if (id == 8) bits += 256;
        }
    }

    /// @dev `encrypt`, metered. Split out so both entry points pause exactly once around it.
    function _encrypt(
        uint8[] memory typeIds,
        uint256[] memory values,
        address contractAddress,
        address userAddress,
        EncryptStack memory stack
    ) private view returns (bytes32[] memory handles, bytes memory inputProof) {
        if (typeIds.length != values.length) {
            revert InputLengthMismatch(typeIds.length, values.length);
        }
        // The index occupies one byte of the handle and `InputVerifier` rejects anything above 254.
        if (values.length == 0 || values.length > 254) revert TooManyInputs(values.length);
        // A real client packs an input into one ciphertext list of at most 2048 bits, and refuses more: an
        // input larger than that passes here only to fail against the real stack.
        uint256 bits = _encryptedBits(typeIds);
        if (bits > MAX_INPUT_BITS) revert TooManyBits(bits);

        uint256 n = values.length;

        bytes32 blobHash = _blobHash(values, contractAddress, userAddress, stack.acl);

        bytes memory cleartextExtraData = _cleartextExtraData(values);

        handles = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            handles[i] = _inputHandle(blobHash, i, typeIds[i], stack.acl);
        }

        // What to sign, who may sign it, and how many must.
        (bytes32 digest, address[] memory signers, uint256 threshold) = _inputProof(
            handles, userAddress, contractAddress, cleartextExtraData, stack.inputVerifier, stack.cleartextVerifier
        );

        // A random threshold-sized subset of the signers the stack named, exactly as the SDK chooses one.
        bytes memory signatures = LibForgeFhevmSigners.packSignatures(
            LibForgeFhevmSigners.randomCoprocessorSignatures(digest, signers, threshold)
        );

        // <len(handles)><len(signatures)><handles: 32 each><signatures: 65 each><cleartextExtraData>
        inputProof = abi.encodePacked(uint8(n), uint8(threshold), _packHandles(handles), signatures, cleartextExtraData);
    }

    /**
     * @dev The digest to sign, and the signer set it will be checked against.
     *
     *      A CLEARTEXT verifier hands all three over itself — it exists to be driven from a test, so the
     *      EIP-712 domain is never rebuilt here and cannot drift from the contract that will check it.
     *
     *      A PRODUCTION verifier has no such function: on a forked chain the stack is the real one and
     *      is left entirely intact, so the same three values are assembled from what it already exposes
     *      (`eip712Domain`, the typehash, the signer set). `LibInputVerifier` does that, and the CALLER
     *      picks between them through `EncryptStack.cleartextVerifier` (forge-fhevm-std decides it from
     *      `IS_CLEARTEXT` and the run's flags), so neither path needs configuring here.
     *
     *      Note that signing is the ONE thing this cannot arrange by itself: the proof must carry
     *      signatures from addresses the verifier has registered. Against a real verifier that means its
     *      coprocessor signer set has to be one this stack holds keys for.
     */
    function _inputProof(
        bytes32[] memory handles,
        address userAddress,
        address contractAddress,
        bytes memory extraData,
        address inputVerifier,
        bool cleartextVerifier
    ) private view returns (bytes32 digest, address[] memory signers, uint256 threshold) {
        if (cleartextVerifier) {
            return ICleartextInputVerifier(inputVerifier).inputProof(handles, userAddress, contractAddress, extraData);
        }
        return LibInputVerifier.inputProof(inputVerifier, handles, userAddress, contractAddress, extraData);
    }

    /**
     * @notice Same bundle from `abi.encode(typeId, value, typeId, value, ...)`, so a caller can write
     *         one expression instead of filling two parallel arrays:
     *
     * ```solidity
     * encrypt(abi.encode(uint8(2), uint256(a), uint8(4), uint256(b)), address(dapp), alice);
     * ```
     *
     * @dev `abi.encode` pads each field to a 32-byte word, so a pair is always 64 bytes and the count
     *      falls out of the length. The words are read raw rather than through `abi.decode`, which cannot
     *      decode a dynamic-length sequence of fixed pairs.
     *
     *      An out-of-range type id is rejected rather than truncated. The array form takes `uint8` and so
     *      cannot express one, but here the caller supplies a full word, and silently narrowing 256 to 0
     *      would turn a typo into a `Bool` handle that verifies and decrypts to the wrong thing.
     */
    function encrypt(bytes memory abiEncodedTypeValuePairs, address contractAddress, address userAddress)
        internal
        view
        returns (bytes32[] memory handles, bytes memory inputProof)
    {
        return encrypt(abiEncodedTypeValuePairs, contractAddress, userAddress, localStack());
    }

    /// @notice Same, against a named stack.
    function encrypt(
        bytes memory abiEncodedTypeValuePairs,
        address contractAddress,
        address userAddress,
        EncryptStack memory stack
    ) internal view returns (bytes32[] memory handles, bytes memory inputProof) {
        uint256 length = abiEncodedTypeValuePairs.length;
        if (length == 0 || length % 64 != 0) revert MalformedTypeValuePairs(length);

        uint256 n = length / 64;
        uint8[] memory typeIds = new uint8[](n);
        uint256[] memory values = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            uint256 typeWord;
            uint256 value;
            assembly {
                let base := add(add(abiEncodedTypeValuePairs, 32), mul(i, 64))
                typeWord := mload(base)
                value := mload(add(base, 32))
            }
            if (typeWord > type(uint8).max) revert InvalidFheTypeId(typeWord);
            typeIds[i] = uint8(typeWord);
            values[i] = value;
        }

        (handles, inputProof) = _encrypt(typeIds, values, contractAddress, userAddress, stack);
    }

    // ---------------------------------------------------------------------------------------------
    // Internals
    // ---------------------------------------------------------------------------------------------

    /**
     * @dev The hash every handle in a bundle is derived from, over the "ciphertext" blob the SDK builds
     *      in `buildWithProofPacked`: per value `nonce(8) || metaData(92) || value(32)`, where the
     *      metadata is `contract || user || ACL || chainId` and is identical for every value.
     *
     *      Nothing is encrypted. The blob carries the plaintext, and exists only because the handle has
     *      to hash over something the protocol would have made a ciphertext.
     *
     *      The nonce is drawn per value with `randomUint`, mirroring the SDK's `crypto.getRandomValues`.
     *      It is the only varying input, so it alone is what makes the same values yield fresh handles.
     */
    function _blobHash(uint256[] memory values, address contractAddress, address userAddress, address acl)
        private
        view
        returns (bytes32)
    {
        bytes memory metaData = abi.encodePacked(contractAddress, userAddress, acl, block.chainid);
        bytes memory ciphertext;
        for (uint256 i = 0; i < values.length; i++) {
            ciphertext = abi.encodePacked(ciphertext, bytes8(bytes32(fvm.randomUint())), metaData, bytes32(values[i]));
        }
        return keccak256(abi.encodePacked(RAW_CT_HASH_DOMAIN, ciphertext));
    }

    /**
     * @dev NOT real extraData. A production bundle carries opaque caller data in this field; a cleartext
     *      bundle smuggles the PLAINTEXTS through it, which is the whole trick of this stack.
     *
     *      One region, two readers. `InputVerifier` folds all of it into the signed EIP-712 digest as
     *      opaque bytes and never looks inside, while `CleartextArithmetic._tryReadCleartextFromProof`
     *      reads the leading 32-byte words straight back out as the values.
     *
     *      The real caller extraData follows the words: a single `0x00`, the v0 format version, which the
     *      SDK hard-codes. It is covered by the digest, so it is reproduced rather than dropped. The
     *      reader locates values by offset, so the trailing byte is invisible to it. A stack using KMS
     *      context ids would send v1 or v2 here instead, and this is the line that would have to change.
     *
     *      Named after the SDK's own `cleartextExtraData` in `buildWithProofPacked`.
     */
    function _cleartextExtraData(uint256[] memory values) private pure returns (bytes memory out) {
        for (uint256 i = 0; i < values.length; i++) {
            out = abi.encodePacked(out, bytes32(values[i]));
        }
        out = abi.encodePacked(out, EXTRA_DATA_V0);
    }

    /**
     * @dev The handle `InputVerifier` expects:
     *      hash21[0:20] || index[21] || chainId[22:29] || fheTypeId[30] || version[31]
     *
     *      where hash21 is the first 21 bytes of
     *      `keccak256("ZK-w_hdl" || blobHash || index || ACL || chainId)`.
     */
    function _inputHandle(bytes32 blobHash, uint256 index, uint8 typeId, address acl) private view returns (bytes32) {
        bytes21 hash21 =
            bytes21(keccak256(abi.encodePacked(HANDLE_HASH_DOMAIN, blobHash, uint8(index), acl, block.chainid)));

        // bytes21 -> bytes32 left-aligns, so bytes 21..31 arrive zeroed and are filled in below.
        uint256 h = uint256(bytes32(hash21));
        h |= index << 80;
        h |= uint256(uint64(block.chainid)) << 16;
        h |= uint256(typeId) << 8;
        h |= uint256(HANDLE_VERSION);
        return bytes32(h);
    }

    /// @dev `abi.encodePacked` on a bytes32[] concatenates with no length prefix — the proof's handle
    ///      section exactly.
    function _packHandles(bytes32[] memory handles) private pure returns (bytes memory out) {
        for (uint256 i = 0; i < handles.length; i++) {
            out = abi.encodePacked(out, handles[i]);
        }
    }
}
