// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {IFHEVMExecutor} from "../../../pkg/src/_host/_internal/interfaces/IFHEVMExecutor.sol";
import {FheType} from "../../../pkg/src/_host/shared/LibFheType.sol";
import {SpecDapp} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @dev Chains executor calls in one transaction: `deep` builds one handle `n` additions deep, `wide` adds `n`
/// independent pairs (the transaction total grows, the depth does not).
contract WrapIsoHcuChain {
    IFHEVMExecutor private immutable EXECUTOR;

    constructor(address executor) {
        EXECUTOR = IFHEVMExecutor(executor);
    }

    function deep(uint256 n) external returns (bytes32 h) {
        h = EXECUTOR.trivialEncrypt(1, FheType.Uint64);
        for (uint256 i; i < n; ++i) {
            h = EXECUTOR.fheAdd(h, h, 0x00);
        }
    }

    function wide(uint256 n) external returns (bytes32 h) {
        for (uint256 i; i < n; ++i) {
            bytes32 x = EXECUTOR.trivialEncrypt(i, FheType.Uint64);
            h = EXECUTOR.fheAdd(x, x, 0x00);
        }
    }
}

/// @notice FP-8 step 5, batch 5d: refusals on two forks of B_F. The HCU depth and transaction limits (and a chain
/// below both), an input whose proof signature is tampered with, an input sent by another user than the one it
/// was encrypted for, and an ACL `allow` by a caller the ACL does not allow. NOT written blind.
contract WrapIsoRefusalsTest is WrapIsoBase {
    bytes32 private constant REFUSALS_SALT = keccak256("fp8.wrap-iso.refusals");
    bytes4 private constant DEPTH_EXCEEDED = bytes4(keccak256("HCUTransactionDepthLimitExceeded()"));
    bytes4 private constant TX_EXCEEDED = bytes4(keccak256("HCUTransactionLimitExceeded()"));
    uint64 private constant A = 1000;
    uint256 private constant TOO_DEEP = 40;
    uint256 private constant TOO_WIDE = 200;

    Outcome[] private _rec;
    address private _alice;
    address private _bob;

    function test_refusalsAreTheSameInBothModes() public {
        (bool live, uint256 b) = _isoTarget();
        if (!live) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(b);
        _alice = makeAddr("isoRefAlice");
        _bob = makeAddr("isoRefBob");
        (SpecDapp onWrap, WrapIsoHcuChain chainW) = _deploy();
        fhevm.selectFork(swapId);
        (SpecDapp onSwap, WrapIsoHcuChain chainS) = _deploy();
        assertEq(address(onWrap), address(onSwap), "SpecDapp is not at one address on both forks");
        assertEq(address(chainW), address(chainS), "the HCU chain is not at one address on both forks");
        fhevm.selectFork(wrapId);
        (externalEuint64 inA, bytes memory proofA) = encryptUint64(A, address(onWrap), _alice);

        Outcome[] memory w = _scenario(onWrap, chainW, inA, proofA);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _scenario(onSwap, chainS, inA, proofA);
        emit log_named_uint("calls compared", w.length);
        _checkExpected(w);
        _assertIso("refusals", w, s);
    }

    function _deploy() private returns (SpecDapp d, WrapIsoHcuChain c) {
        d = new SpecDapp{salt: REFUSALS_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
        c = new WrapIsoHcuChain{salt: REFUSALS_SALT}(entry.fhevmExecutor);
    }

    function _scenario(SpecDapp d, WrapIsoHcuChain c, externalEuint64 inA, bytes memory proofA)
        private
        returns (Outcome[] memory r)
    {
        delete _rec;
        // HCU limits
        _at(address(c), "deep(5)", _alice, abi.encodeCall(WrapIsoHcuChain.deep, (5)));
        _at(address(c), "deep(TOO_DEEP)", _alice, abi.encodeCall(WrapIsoHcuChain.deep, (TOO_DEEP)));
        _at(address(c), "wide(10)", _alice, abi.encodeCall(WrapIsoHcuChain.wide, (10)));
        _at(address(c), "wide(TOO_WIDE)", _alice, abi.encodeCall(WrapIsoHcuChain.wide, (TOO_WIDE)));
        // inputs
        _at(address(d), "in64(A) tampered signature", _alice, abi.encodeCall(SpecDapp.in64, (inA, _tampered(proofA))));
        _at(address(d), "in64(A) sent by bob", _bob, abi.encodeCall(SpecDapp.in64, (inA, proofA)));
        bytes32 h = _at(address(d), "in64(A)", _alice, abi.encodeCall(SpecDapp.in64, (inA, proofA)));
        // ACL
        _at(entry.acl, "allow(A) by bob", _bob, abi.encodeWithSignature("allow(bytes32,address)", h, _bob));
        _at(entry.acl, "allow(A) by alice", _alice, abi.encodeWithSignature("allow(bytes32,address)", h, _bob));
        r = _rec;
    }

    /// @dev What both modes must give, beyond agreeing.
    function _checkExpected(Outcome[] memory w) private pure {
        require(w[0].ok, "deep(5) was refused");
        require(!w[1].ok && bytes4(w[1].revertData) == DEPTH_EXCEEDED, "deep(TOO_DEEP): not the depth limit");
        require(w[2].ok, "wide(10) was refused");
        require(!w[3].ok && bytes4(w[3].revertData) == TX_EXCEEDED, "wide(TOO_WIDE): not the transaction limit");
        require(!w[4].ok, "an input with a tampered signature was accepted");
        require(!w[5].ok, "an input sent by another user was accepted");
        require(w[6].ok, "the input was refused");
        require(!w[7].ok, "bob allowed a handle he is not allowed on");
        require(w[8].ok, "alice could not allow bob");
    }

    /// @dev The proof is `numHandles (1 byte), numSigners (1 byte), handles (32 bytes each), signatures (65 bytes
    /// each), extra data`: one byte of the first signature's `r` is flipped.
    function _tampered(bytes memory proof) private pure returns (bytes memory t) {
        t = bytes.concat(proof);
        uint256 at = 2 + 32 * uint8(proof[0]) + 5;
        t[at] = t[at] ^ 0xff;
    }

    function _at(address target, string memory label, address caller, bytes memory data) private returns (bytes32) {
        Outcome memory o = _recordAt(target, label, caller, data);
        _rec.push(o);
        return o.result;
    }
}
