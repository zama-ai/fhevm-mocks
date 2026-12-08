// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {SignedDecryptionPermit, TransportKeypair} from "../../../pkg/src/TestFhevm.sol";
import {SpecDapp} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 5, batch 5b: decryption on two forks of B_F. Public decryption (value, signed proof, the
/// proof checked on chain), user decryption, delegated user decryption, and the refusals of each. A decryption is
/// recorded as an `Outcome`: `ok`, the cleartext as `plaintext`, `keccak256` of the decryption proof as `result`
/// (zero when there is none), and the revert data when it is refused. NOT written blind.
contract WrapIsoDecryptTest is WrapIsoBase {
    bytes32 private constant DECRYPT_SALT = keccak256("fp8.wrap-iso.decrypt");
    uint64 private constant A = 1000;
    uint64 private constant B = 37;
    /// @dev Transport keypairs may draw from forge's random stream: each mode starts its run from this seed.
    uint256 private constant RNG_SEED = 8;

    Outcome[] private _rec;
    SpecDapp private _d;
    address private _alice;
    uint256 private _aliceKey;
    address private _bob;
    uint256 private _bobKey;
    uint256 private _carolKey;
    bytes32 private _hPublic;
    bytes32 private _hPrivate;
    /// @dev The proof of the last signed public decryption, sent to `checkSigs`.
    bytes private _lastProof;

    function test_decryptionIsTheSameInBothModes() public {
        (bool live, uint256 b) = _isoTarget();
        if (!live) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(b);
        (_alice, _aliceKey) = makeAddrAndKey("isoDecAlice");
        (_bob, _bobKey) = makeAddrAndKey("isoDecBob");
        (, _carolKey) = makeAddrAndKey("isoDecCarol");
        SpecDapp onWrap = _deploy();
        fhevm.selectFork(swapId);
        SpecDapp onSwap = _deploy();
        assertEq(address(onWrap), address(onSwap), "SpecDapp is not at one address on both forks");
        fhevm.selectFork(wrapId);
        (externalEuint64 inA, bytes memory proofA) = encryptUint64(A, address(onWrap), _alice);
        (externalEuint64 inB, bytes memory proofB) = encryptUint64(B, address(onWrap), _alice);

        vm.setSeed(RNG_SEED);
        Outcome[] memory w = _scenario(onWrap, inA, proofA, inB, proofB);
        fhevm.selectFork(swapId);
        vm.setSeed(RNG_SEED);
        Outcome[] memory s = _scenario(onSwap, inA, proofA, inB, proofB);
        emit log_named_uint("calls compared", w.length);
        _checkExpected(w);
        _checkExpected(s);
        _setProofsAside(w, s);
        _assertIso("decrypt", w, s);
    }

    /// @dev The one call whose `result` cannot agree: the signed public decryption (call 4). Its proof ends with the
    /// KMS context it is signed for. The newer-stack path keeps the chain's own context and replaces its signers;
    /// the swap defines a cleartext context of its own. Two contexts, two digests, two proofs (measured 2026-12-08
    /// on both labnet stand-ins: four signatures each, context ...01 against ...02). Each proof is checked on its
    /// own fork instead: `_checkExpected` requires a non-empty proof (call 4) that `checkSigs` accepts (call 5).
    /// The proof's hash is then set aside, and every other field of call 4 is still compared.
    function _setProofsAside(Outcome[] memory w, Outcome[] memory s) private pure {
        w[4].result = bytes32(0);
        s[4].result = bytes32(0);
    }

    function _deploy() private returns (SpecDapp d) {
        d = new SpecDapp{salt: DECRYPT_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
    }

    function _scenario(SpecDapp d, externalEuint64 inA, bytes memory proofA, externalEuint64 inB, bytes memory proofB)
        private
        returns (Outcome[] memory r)
    {
        delete _rec;
        _d = d;
        _hPublic = _call("in64(A)", _alice, abi.encodeCall(SpecDapp.in64, (inA, proofA))).result;
        _hPrivate = _call("in64(B)", _alice, abi.encodeCall(SpecDapp.in64, (inB, proofB))).result;
        _call("pub64(A)", _alice, abi.encodeCall(SpecDapp.pub64, (euint64.wrap(_hPublic))));
        _public();
        _user();
        _delegated();
        r = _rec;
    }

    function _public() private {
        _dec("decryptPublic(A)", abi.encodeCall(this.xDecryptPublic, (_hPublic)));
        _dec("decryptPublicWithSignatures(A)", abi.encodeCall(this.xDecryptPublicSigned, (_hPublic)));
        bytes32[] memory hs = new bytes32[](1);
        hs[0] = _hPublic;
        _call(
            "checkSigs(A, proof)", _alice, abi.encodeCall(SpecDapp.checkSigs, (hs, abi.encode(uint256(A)), _lastProof))
        );
        _dec("decryptPublic(B) not public", abi.encodeCall(this.xDecryptPublic, (_hPrivate)));
    }

    function _user() private {
        _dec("decrypt(B) by alice", abi.encodeCall(this.xDecryptUser, (_hPrivate, _aliceKey)));
        _dec("decrypt(B) by carol", abi.encodeCall(this.xDecryptUser, (_hPrivate, _carolKey)));
    }

    function _delegated() private {
        _dec("delegated decrypt(B) by bob, before", abi.encodeCall(this.xDecryptDelegated, (_hPrivate, _bobKey)));
        _call(
            "alice delegates to bob",
            _alice,
            abi.encodeWithSignature(
                "delegateForUserDecryption(address,address,uint64)", _bob, address(_d), uint64(block.timestamp + 1 days)
            ),
            entry.acl
        );
        _dec("delegated decrypt(B) by bob", abi.encodeCall(this.xDecryptDelegated, (_hPrivate, _bobKey)));
        _dec("delegated decrypt(B) by carol", abi.encodeCall(this.xDecryptDelegated, (_hPrivate, _carolKey)));
    }

    /// @dev What both modes must give, beyond agreeing (the comparison alone would pass two equal wrong records).
    function _checkExpected(Outcome[] memory w) private pure {
        require(w[3].ok && w[3].plaintext == A, "decryptPublic(A) does not return A");
        require(w[4].ok && w[4].plaintext == A && w[4].result != bytes32(0), "no signed public decryption of A");
        require(w[5].ok, "checkSigs refused the proof of A");
        require(!w[6].ok, "a handle that is not public was decrypted publicly");
        require(w[7].ok && w[7].plaintext == B, "alice cannot decrypt B");
        require(!w[8].ok, "carol decrypted B");
        require(!w[9].ok, "bob decrypted B before the delegation");
        require(w[10].ok, "alice could not delegate");
        require(w[11].ok && w[11].plaintext == B, "bob cannot decrypt B as alice's delegate");
        require(!w[12].ok, "carol decrypted B as alice's delegate");
    }

    // -- Recording -------------------------------------------------------------------------------------------------

    function _call(string memory label, address caller, bytes memory data) private returns (Outcome memory o) {
        o = _call(label, caller, data, address(_d));
    }

    function _call(string memory label, address caller, bytes memory data, address target)
        private
        returns (Outcome memory o)
    {
        o = _recordAt(target, label, caller, data);
        _rec.push(o);
    }

    /// @dev A decryption through one of the `x…` functions below, which return `(cleartext, proof hash)`.
    function _dec(string memory label, bytes memory data) private returns (Outcome memory o) {
        o.label = label;
        uint256 before = gasleft();
        (bool ok, bytes memory ret) = address(this).call(data);
        o.gas = before - gasleft();
        o.ok = ok;
        if (ok) {
            (o.plaintext, o.result) = abi.decode(ret, (uint256, bytes32));
            o.hasPlaintext = true;
        } else {
            o.revertData = ret;
        }
        _rec.push(o);
    }

    function xDecryptPublic(bytes32 h) external returns (uint256, bytes32) {
        return (decryptPublic(euint64.wrap(h)), bytes32(0));
    }

    function xDecryptPublicSigned(bytes32 h) external returns (uint256, bytes32) {
        (uint64 clear, bytes memory proof) = decryptPublicWithSignatures(euint64.wrap(h));
        _lastProof = proof;
        return (clear, keccak256(proof));
    }

    function xDecryptUser(bytes32 h, uint256 key) external returns (uint256, bytes32) {
        return (decrypt(euint64.wrap(h), address(_d), key), bytes32(0));
    }

    /// @dev The signer of `key` reads through alice's access: the permit names alice.
    function xDecryptDelegated(bytes32 h, uint256 key) external returns (uint256, bytes32) {
        TransportKeypair memory keypair = generateTransportKeypair();
        address[] memory contracts = new address[](1);
        contracts[0] = address(_d);
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(key, keypair, contracts, block.timestamp, 1 days, _alice);
        return (decrypt(euint64.wrap(h), address(_d), keypair, permit), bytes32(0));
    }
}
