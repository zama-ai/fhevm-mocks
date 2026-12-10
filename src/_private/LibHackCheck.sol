// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {FORGE_VM_ADDRESS} from "../_host/IForgeVm.sol";
import {EncryptStack, LibForgeFhevmEncrypt} from "../_host/LibForgeFhevmEncrypt.sol";
import {LibForgeFhevmPublicDecrypt} from "../_host/LibForgeFhevmPublicDecrypt.sol";
import {LibForgeFhevmSigners} from "../_host/LibForgeFhevmSigners.sol";
import {
    HandleContractPair,
    LibKmsVerifier,
    SignerSignaturePair,
    UserDecryptRequestV1
} from "../_host/shared/LibKmsVerifier.sol";
import {ForkHCULimitWrapper} from "./ForkHCULimitWrapper.sol";

interface IHackCheckExecutor {
    function verifyInput(bytes32 inputHandle, address userAddress, bytes memory inputProof, uint8 inputType)
        external
        returns (bytes32);
    function fheAdd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32);
}

interface IHackCheckAcl {
    function paused() external view returns (bool);
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
    function allow(bytes32 handle, address account) external;
    function allowForDecryption(bytes32[] memory handlesList) external;
}

/// The chain's contracts that the check calls.
/// The plaintexts are read from the executor, which the wrapper makes answer `plaintexts(handle)`: the library's
/// own source in wrap mode (`FhevmVm._resolve`).
struct HackCheckStack {
    address acl;
    address executor;
    address inputVerifier;
    address kmsVerifier;
    /// @dev The wrapped `HCULimit` (`ForkHCULimitWrapper`), which keeps an HCU reading per handle.
    address hcuLimit;
}

/// THE PROBE: the dapp of the check. It makes the calls a dapp makes, so that the chain sees a contract as the
/// caller, exactly as in a test, and returns the outcome instead of reverting, so that the check can name it.
contract HackCheckProbe {
    /// @notice What a dapp does with two inputs: verify both, add them, keep the sum for itself and `user`, and
    ///         make it publicly decryptable.
    function addAndAllow(address executor, address acl, bytes32 a, bytes32 b, address user, bytes calldata proof)
        external
        returns (bytes32 sum)
    {
        bytes32 ea = IHackCheckExecutor(executor).verifyInput(a, user, proof, 5);
        bytes32 eb = IHackCheckExecutor(executor).verifyInput(b, user, proof, 5);
        sum = IHackCheckExecutor(executor).fheAdd(ea, eb, 0x00);
        IHackCheckAcl(acl).allow(sum, address(this));
        IHackCheckAcl(acl).allow(sum, user);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = sum;
        IHackCheckAcl(acl).allowForDecryption(handles);
    }

    function verifyInput(address executor, bytes32 handle, address user, bytes calldata proof, uint8 fheType)
        external
        returns (bool ok, bytes memory ret)
    {
        (ok, ret) = executor.call(
            abi.encodeWithSignature("verifyInput(bytes32,address,bytes,uint8)", handle, user, proof, fheType)
        );
    }

    function checkSignatures(
        address kmsVerifier,
        bytes32[] calldata handles,
        bytes calldata cleartexts,
        bytes calldata proof
    ) external returns (bool ok, bytes memory ret) {
        (ok, ret) = kmsVerifier.call(
            abi.encodeWithSignature(
                "verifyDecryptionEIP712KMSSignatures(bytes32[],bytes,bytes)", handles, cleartexts, proof
            )
        );
    }
}

/**
 * @title LibHackCheck
 * @notice The fork-time self-check of the hack (`LibHack`), checks 1 to 3: on the chain's own contracts, the
 *         library's signers are the ones that count, and an input, an operation and both decryptions work end to
 *         end through the wrapped executor.
 *
 * @dev NO FALSE PASS (owner rule, 2026-12-07). The check is judged first on the stacks it lets through:
 *      - every probe takes the path that a test takes: the library's own encrypt and decryption code builds
 *        the proofs, and the chain's `FHEVMExecutor` and `KMSVerifier` judge them, called by a contract;
 *      - every acceptance is paired with a refusal that a verifier which accepts everything would fail: the
 *        decryption proof for another value, the input for another user;
 *      - every value is drawn fresh and non-zero; every input is fresh (the `InputVerifier` caches a verified
 *        proof for the rest of the transaction, keyed by contract, user and proof).
 *
 * @dev ONLY "FUTURE" IS KNOWN. The check assumes no version: no version-specific function, no version string.
 *      What it observes is the only guard.
 *
 * @dev REFUSED BY NAME. A library path that cannot build its proof reverts with its own error (for example
 *      `UnknownKmsSigner`: the chain's signers are not the library's). A chain call that refuses is wrapped with
 *      the step's name and the chain's revert data. The engine shows either in its `FUTURE PROTOCOL REFUSED` box,
 *      by name (`LibFutureStepError`).
 *
 * @dev FORGE-FHEVM-STD ONLY, in `_private/`.
 */
library LibHackCheck {
    Vm private constant VM = Vm(FORGE_VM_ADDRESS);

    /// @dev `FheType.Uint64`.
    uint8 private constant UINT64 = 5;

    /// @notice Check 1: the chain's `KMSVerifier` refused a decryption proof that the library's signers signed.
    error CheckKmsProofRefused(bytes reason);
    /// @notice Check 1: the chain's `KMSVerifier` accepted the library's proof for another value.
    error CheckKmsAcceptedAnAlteredValue();
    /// @notice Check 2: the chain's executor refused an input that the library's encrypt path built.
    error CheckInputRefused(bytes reason);
    /// @notice Check 2: the chain's executor accepted the input but returned another handle.
    error CheckInputReturnedAnotherHandle(bytes32 expected, bytes32 actual);
    /// @notice Check 2: the chain's executor accepted the input for another user than the one it was signed for.
    error CheckInputAcceptedForAnotherUser();
    /// @notice Check 3: the chain's ACL is paused at this block; no operation can run.
    error CheckAclPaused();
    /// @notice Check 3: the probe's operation (verify both inputs, add, allow) was refused by the chain.
    error CheckOperationRefused(bytes reason);
    /// @notice Check 3: the chain's `HCULimit` took no reading of the sum: the chain's executor did not run it.
    error CheckNoHcuReading(bytes32 handle);
    /// @notice Check 3: the user decryption of the sum gave another value than `a + b`.
    error CheckUserDecryptGaveAnotherValue(uint256 expected, uint256 actual);
    /// @notice Check 3: the public decryption of the sum gave another value than `a + b`.
    error CheckPublicDecryptGaveAnotherValue(uint256 expected, uint256 actual);
    /// @notice Check 3: the chain's `KMSVerifier` refused the library's proof for the decrypted sum.
    error CheckKmsRefusedTheSum(bytes reason);
    /// @notice Check 3: the chain's `KMSVerifier` accepted the proof of the sum for `a + b + 1`.
    error CheckKmsAcceptedAnotherSum();
    /// @notice Check 3: the chain's ACL lets a user decrypt the sum that nobody allowed.
    error CheckAclAllowsAnUnauthorizedUser(address user);

    /**
     * @notice Checks 1 to 3, in that order, through a fresh probe contract, and leaves no trace: the user's tests
     *         start from the chain as it was before the check.
     * @dev Everything the checks write is undone by a snapshot: the probe and the caller's nonce, the records of
     *      the wrapper, the ACL's permissions, and the chain's HCU meter for the block (which the check's operation
     *      consumed, and which would otherwise count against the user's tests). On a refusal the revert undoes it.
     *      What a snapshot cannot undo is the cheatcode random generator, which has moved on.
     */
    function run(HackCheckStack memory stack) internal {
        uint256 snapshot = VM.snapshotState();
        HackCheckProbe probe = new HackCheckProbe();
        checkKms(stack, probe);
        checkInput(stack, probe);
        checkEndToEnd(stack, probe);
        VM.revertToStateAndDelete(snapshot);
    }

    /**
     * @notice Check 1: a public decryption proof that the library signs for a fresh value is accepted by the
     *         chain's `KMSVerifier`; the same proof for another value is refused.
     */
    function checkKms(HackCheckStack memory stack, HackCheckProbe probe) internal {
        uint256 value = VM.randomUint(1, type(uint64).max - 1);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = keccak256(abi.encode("fhevm.hack.check.kms", value));
        bytes memory cleartexts = abi.encode(value);

        (, bytes memory proof) =
            LibForgeFhevmPublicDecrypt.decryptPublicWithProof(handles, stack.kmsVerifier, cleartexts);

        (bool ok, bytes memory ret) = probe.checkSignatures(stack.kmsVerifier, handles, cleartexts, proof);
        if (!_isTrue(ok, ret)) revert CheckKmsProofRefused(ret);

        (ok, ret) = probe.checkSignatures(stack.kmsVerifier, handles, abi.encode(value + 1), proof);
        if (_isTrue(ok, ret)) revert CheckKmsAcceptedAnAlteredValue();
    }

    /**
     * @notice Check 2: an input that the library's encrypt path builds for the probe and a check user passes the
     *         chain's executor and returns its handle; the same input for another user is refused.
     */
    function checkInput(HackCheckStack memory stack, HackCheckProbe probe) internal {
        address user = VM.addr(uint256(keccak256("fhevm.hack.check.user")));
        address otherUser = VM.addr(uint256(keccak256("fhevm.hack.check.other-user")));

        uint8[] memory typeIds = new uint8[](1);
        typeIds[0] = UINT64;
        uint256[] memory values = new uint256[](1);
        values[0] = VM.randomUint(1, type(uint64).max);
        (bytes32[] memory handles, bytes memory proof) = LibForgeFhevmEncrypt.encrypt(
            typeIds,
            values,
            address(probe),
            user,
            EncryptStack({inputVerifier: stack.inputVerifier, acl: stack.acl, cleartextVerifier: false})
        );

        (bool ok, bytes memory ret) = probe.verifyInput(stack.executor, handles[0], user, proof, UINT64);
        if (!ok) revert CheckInputRefused(ret);
        bytes32 returned = ret.length == 32 ? abi.decode(ret, (bytes32)) : bytes32(0);
        if (returned != handles[0]) revert CheckInputReturnedAnotherHandle(handles[0], returned);

        (ok,) = probe.verifyInput(stack.executor, handles[0], otherUser, proof, UINT64);
        if (ok) revert CheckInputAcceptedForAnotherUser();
    }

    /**
     * @notice Check 3: encrypt `a` and `b`, add them through the chain's executor, decrypt the sum both ways.
     *         Both decryptions must give `a + b`, the chain's `KMSVerifier` must accept the library's proof for that
     *         value and refuse it for `a + b + 1`, the chain's `HCULimit` must have a reading of the sum (the chain's
     *         executor ran the operation, not only the wrapper), and a user nobody allowed must not be allowed.
     */
    function checkEndToEnd(HackCheckStack memory stack, HackCheckProbe probe) internal {
        if (IHackCheckAcl(stack.acl).paused()) revert CheckAclPaused();

        uint256 userKey = uint256(keccak256("fhevm.hack.check.user"));
        address user = VM.addr(userKey);
        (uint256 a, uint256 b) = _twoValues();
        uint256 sum = a + b;

        bytes32 h = _add(stack, probe, user, a, b);
        if (ForkHCULimitWrapper(stack.hcuLimit).hcuOf(h) == 0) revert CheckNoHcuReading(h);

        uint256 userClear = _userDecrypt(stack, address(probe), h, userKey);
        if (userClear != sum) revert CheckUserDecryptGaveAnotherValue(sum, userClear);

        _publicDecryptAndVerify(stack, probe, h, userClear, sum);

        address stranger = VM.addr(uint256(keccak256("fhevm.hack.check.other-user")));
        if (IHackCheckAcl(stack.acl).persistAllowed(h, stranger)) revert CheckAclAllowsAnUnauthorizedUser(stranger);
    }

    /// @dev The public decryption of `h` must give `sum`, and its proof must pass the chain's `KMSVerifier` for the
    ///      user decryption's value and fail for `sum + 1`. The user decryption has no on-chain verification of its
    ///      own: the public proof of the same handle is what confirms its value.
    function _publicDecryptAndVerify(
        HackCheckStack memory stack,
        HackCheckProbe probe,
        bytes32 h,
        uint256 userClear,
        uint256 sum
    ) private {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = h;
        (bytes memory publicValues, bytes memory proof) = LibForgeFhevmPublicDecrypt.decryptPublicWithProof(
            handles, stack.kmsVerifier, stack.acl, stack.executor, false
        );
        uint256 publicClear = abi.decode(publicValues, (uint256));
        if (publicClear != sum) revert CheckPublicDecryptGaveAnotherValue(sum, publicClear);

        (bool ok, bytes memory ret) = probe.checkSignatures(stack.kmsVerifier, handles, abi.encode(userClear), proof);
        if (!_isTrue(ok, ret)) revert CheckKmsRefusedTheSum(ret);
        (ok, ret) = probe.checkSignatures(stack.kmsVerifier, handles, abi.encode(sum + 1), proof);
        if (_isTrue(ok, ret)) revert CheckKmsAcceptedAnotherSum();
    }

    /// @dev Two fresh, distinct, non-zero values whose sum fits a `euint64`.
    function _twoValues() private view returns (uint256 a, uint256 b) {
        a = VM.randomUint(1, 1 << 62);
        b = VM.randomUint(1, 1 << 62);
        if (b == a) b = a + 1;
    }

    /// @dev Both values in one input from the library's encrypt path; the probe verifies, adds and allows.
    function _add(HackCheckStack memory stack, HackCheckProbe probe, address user, uint256 a, uint256 b)
        private
        returns (bytes32 sum)
    {
        (bytes32[] memory inputs, bytes memory inputProof) = _encryptTwo(stack, address(probe), user, a, b);
        (bool ok, bytes memory ret) = address(probe)
            .call(
                abi.encodeCall(
                    HackCheckProbe.addAndAllow, (stack.executor, stack.acl, inputs[0], inputs[1], user, inputProof)
                )
            );
        if (!ok) revert CheckOperationRefused(ret);
        sum = abi.decode(ret, (bytes32));
    }

    function _encryptTwo(HackCheckStack memory stack, address probe, address user, uint256 a, uint256 b)
        private
        view
        returns (bytes32[] memory inputs, bytes memory inputProof)
    {
        uint8[] memory typeIds = new uint8[](2);
        typeIds[0] = UINT64;
        typeIds[1] = UINT64;
        uint256[] memory values = new uint256[](2);
        values[0] = a;
        values[1] = b;
        (inputs, inputProof) = LibForgeFhevmEncrypt.encrypt(
            typeIds,
            values,
            probe,
            user,
            EncryptStack({inputVerifier: stack.inputVerifier, acl: stack.acl, cleartextVerifier: false})
        );
    }

    /// @dev The library's user decryption on a fork stack: a request signed by the user, the answer masked to a
    ///      fresh transport key, unmasked here. The library checks the chain's ACL for the user and the probe.
    function _userDecrypt(HackCheckStack memory stack, address probe, bytes32 h, uint256 userKey)
        private
        returns (uint256)
    {
        (bytes memory transportPublicKey,) = LibForgeFhevmSigners.generateTransportKeypair();
        (UserDecryptRequestV1 memory request, SignerSignaturePair memory signed) =
            _signedRequest(stack.kmsVerifier, probe, transportPublicKey, userKey);

        HandleContractPair[] memory pairs = new HandleContractPair[](1);
        pairs[0] = HandleContractPair({handle: h, contractAddress: probe});
        (bytes memory payload,,,) = LibKmsVerifier.userDecryptV1OnForkStack(
            stack.kmsVerifier, stack.acl, stack.executor, pairs, request, signed
        );
        return _unmask(payload, transportPublicKey);
    }

    function _signedRequest(address kmsVerifier, address probe, bytes memory transportPublicKey, uint256 userKey)
        private
        view
        returns (UserDecryptRequestV1 memory request, SignerSignaturePair memory signed)
    {
        address[] memory contracts = new address[](1);
        contracts[0] = probe;
        request = UserDecryptRequestV1({
            transportPublicKey: transportPublicKey,
            contractAddresses: contracts,
            startTimestamp: block.timestamp,
            durationDays: 1
        });
        (bytes32 digest,) = LibKmsVerifier.userDecryptDigestV1OnStack(kmsVerifier, request);
        (uint8 v, bytes32 r, bytes32 s) = VM.sign(userKey, digest);
        signed = SignerSignaturePair({signer: VM.addr(userKey), signature: abi.encodePacked(r, s, v)});
    }

    /// @dev The payload is `abi.encode(cleartexts XOR mask, extraData)`; the mask is the first word of the key.
    function _unmask(bytes memory payload, bytes memory transportPublicKey) private pure returns (uint256) {
        (uint256[] memory masked,) = abi.decode(payload, (uint256[], bytes));
        uint256 mask;
        assembly {
            mask := mload(add(transportPublicKey, 32))
        }
        return masked[0] ^ mask;
    }

    /// @dev A call that succeeded and returned exactly `true`.
    function _isTrue(bool ok, bytes memory ret) private pure returns (bool) {
        return ok && ret.length == 32 && abi.decode(ret, (uint256)) == 1;
    }
}
