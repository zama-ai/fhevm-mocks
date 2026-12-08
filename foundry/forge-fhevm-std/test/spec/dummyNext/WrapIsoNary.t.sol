// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {IFHEVMExecutor} from "../../../pkg/src/_host/_internal/interfaces/IFHEVMExecutor.sol";
import {FheType} from "../../../pkg/src/_host/shared/LibFheType.sol";
import {SpecDapp} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 5, batch 5c: `fheSum`, `fheIsIn` and `fheMulDiv` on two forks of B_F, called on the executor
/// directly (`SpecDapp` does not reach them), by a caller the ACL allows on the operands, then the executor's
/// refusals of each. NOT written blind.
contract WrapIsoNaryTest is WrapIsoBase {
    bytes32 private constant NARY_SALT = keccak256("fp8.wrap-iso.nary");
    uint64 private constant A = 1000;
    uint64 private constant B = 37;
    uint64 private constant C = 5;
    bytes1 private constant FACTOR2_ENCRYPTED = 0x01;
    bytes1 private constant FACTOR2_SCALAR = 0x03;

    Outcome[] private _rec;
    address private _alice;
    bytes32 private _a;
    bytes32 private _bb;
    bytes32 private _c;

    function test_sumIsInAndMulDivAreTheSameInBothModes() public {
        (bool live, uint256 b) = _isoTarget();
        if (!live) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(b);
        _alice = makeAddr("isoNaryAlice");
        SpecDapp onWrap = _deploy();
        fhevm.selectFork(swapId);
        SpecDapp onSwap = _deploy();
        assertEq(address(onWrap), address(onSwap), "SpecDapp is not at one address on both forks");
        fhevm.selectFork(wrapId);
        bytes[3] memory proofs;
        externalEuint64[3] memory ins;
        (ins[0], proofs[0]) = encryptUint64(A, address(onWrap), _alice);
        (ins[1], proofs[1]) = encryptUint64(B, address(onWrap), _alice);
        (ins[2], proofs[2]) = encryptUint64(C, address(onWrap), _alice);

        Outcome[] memory w = _scenario(onWrap, ins, proofs);
        fhevm.selectFork(swapId);
        Outcome[] memory s = _scenario(onSwap, ins, proofs);
        emit log_named_uint("calls compared", w.length);
        _checkExpected(w);
        _assertIso("nary", w, s);
    }

    function _deploy() private returns (SpecDapp d) {
        d = new SpecDapp{salt: NARY_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
    }

    function _scenario(SpecDapp d, externalEuint64[3] memory ins, bytes[3] memory proofs)
        private
        returns (Outcome[] memory r)
    {
        delete _rec;
        _a = _at(address(d), "in64(A)", _alice, abi.encodeCall(SpecDapp.in64, (ins[0], proofs[0])));
        _bb = _at(address(d), "in64(B)", _alice, abi.encodeCall(SpecDapp.in64, (ins[1], proofs[1])));
        _c = _at(address(d), "in64(C)", _alice, abi.encodeCall(SpecDapp.in64, (ins[2], proofs[2])));
        _sums();
        _isIns();
        _mulDivs();
        r = _rec;
    }

    function _sums() private {
        _ex("fheSum(A, B, C)", _alice, abi.encodeCall(IFHEVMExecutor.fheSum, (_list(_a, _bb, _c), FheType.Uint64)));
        _ex("fheSum(A) one value", _alice, abi.encodeCall(IFHEVMExecutor.fheSum, (_one(_a), FheType.Uint64)));
        bytes32[] memory tooMany = new bytes32[](61);
        for (uint256 i; i < tooMany.length; ++i) {
            tooMany[i] = _a;
        }
        _ex("fheSum(61 values)", _alice, abi.encodeCall(IFHEVMExecutor.fheSum, (tooMany, FheType.Uint64)));
        _ex("fheSum as Bool", _alice, abi.encodeCall(IFHEVMExecutor.fheSum, (_list(_a, _bb, _c), FheType.Bool)));
        _ex(
            "fheSum by a stranger",
            makeAddr("isoNaryStranger"),
            abi.encodeCall(IFHEVMExecutor.fheSum, (_list(_a, _bb, _c), FheType.Uint64))
        );
    }

    function _isIns() private {
        _ex(
            "fheIsIn(B, [A, B, C])",
            _alice,
            abi.encodeCall(IFHEVMExecutor.fheIsIn, (_bb, _list(_a, _bb, _c), FheType.Uint64))
        );
        _ex("fheIsIn(A, [B, C])", _alice, abi.encodeCall(IFHEVMExecutor.fheIsIn, (_a, _two(_bb, _c), FheType.Uint64)));
        _ex("fheIsIn wrong type", _alice, abi.encodeCall(IFHEVMExecutor.fheIsIn, (_a, _two(_bb, _c), FheType.Uint32)));
    }

    function _mulDivs() private {
        _ex(
            "fheMulDiv(A, B, 7)",
            _alice,
            abi.encodeCall(IFHEVMExecutor.fheMulDiv, (_a, _bb, bytes32(uint256(7)), FACTOR2_ENCRYPTED))
        );
        _ex(
            "fheMulDiv(A, 3 scalar, 7)",
            _alice,
            abi.encodeCall(IFHEVMExecutor.fheMulDiv, (_a, bytes32(uint256(3)), bytes32(uint256(7)), FACTOR2_SCALAR))
        );
        _ex(
            "fheMulDiv by zero",
            _alice,
            abi.encodeCall(IFHEVMExecutor.fheMulDiv, (_a, _bb, bytes32(0), FACTOR2_ENCRYPTED))
        );
        _ex(
            "fheMulDiv bad scalar byte",
            _alice,
            abi.encodeCall(IFHEVMExecutor.fheMulDiv, (_a, _bb, bytes32(uint256(7)), bytes1(0x02)))
        );
    }

    /// @dev What both modes must give, beyond agreeing.
    function _checkExpected(Outcome[] memory w) private pure {
        require(w[3].ok && w[3].plaintext == A + B + C, "fheSum(A, B, C)");
        require(w[4].ok && w[4].plaintext == A, "fheSum(A)");
        require(!w[5].ok, "fheSum of 61 values was accepted");
        require(!w[6].ok, "fheSum as Bool was accepted");
        require(!w[7].ok, "fheSum by a stranger was accepted");
        require(w[8].ok && w[8].plaintext == 1, "fheIsIn(B, [A, B, C])");
        require(w[9].ok && w[9].plaintext == 0, "fheIsIn(A, [B, C])");
        require(!w[10].ok, "fheIsIn of the wrong type was accepted");
        require(w[11].ok && w[11].plaintext == (uint256(A) * B) / 7, "fheMulDiv(A, B, 7)");
        require(w[12].ok && w[12].plaintext == (uint256(A) * 3) / 7, "fheMulDiv(A, 3, 7)");
        require(!w[13].ok, "fheMulDiv by zero was accepted");
        require(!w[14].ok, "fheMulDiv with a bad scalar byte was accepted");
    }

    // -- Recording -------------------------------------------------------------------------------------------------

    function _ex(string memory label, address caller, bytes memory data) private {
        _at(entry.fhevmExecutor, label, caller, data);
    }

    function _at(address target, string memory label, address caller, bytes memory data) private returns (bytes32) {
        Outcome memory o = _recordAt(target, label, caller, data);
        _rec.push(o);
        return o.result;
    }

    function _one(bytes32 x) private pure returns (bytes32[] memory l) {
        l = new bytes32[](1);
        l[0] = x;
    }

    function _two(bytes32 x, bytes32 y) private pure returns (bytes32[] memory l) {
        l = new bytes32[](2);
        (l[0], l[1]) = (x, y);
    }

    function _list(bytes32 x, bytes32 y, bytes32 z) private pure returns (bytes32[] memory l) {
        l = new bytes32[](3);
        (l[0], l[1], l[2]) = (x, y, z);
    }
}
