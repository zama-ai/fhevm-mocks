// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ebool, euint8, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {SpecDapp, SpecOps} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 5, batch 5a: every operation `SpecDapp` reaches (inputs, binary, scalar, shifts, unary, casts,
/// select, booleans, trivial encryption, random), on two forks of B_F. `SpecDapp` is deployed with CREATE2 on each
/// fork, at one address, configured for the entry's stack. NOT written blind.
contract WrapIsoOpsTest is WrapIsoBase {
    bytes32 private constant OPS_SALT = keccak256("fp8.wrap-iso.ops");
    uint64 private constant A = 1000;
    uint64 private constant B = 37;
    /// @dev Random cleartexts come from forge's random stream (`vm.randomUint` in `CleartextForgeArithmetic`), which
    /// one test shares across forks: each mode starts its run from this seed, so both draw the same values.
    uint256 private constant RNG_SEED = 8;

    Outcome[] private _ops;

    function test_everyOperationIsTheSameInBothModes() public {
        (bool live, uint256 b) = _isoTarget();
        if (!live) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(b);
        address alice = makeAddr("isoAlice");
        SpecDapp onWrap = _deployOps();
        fhevm.selectFork(swapId);
        SpecDapp onSwap = _deployOps();
        assertEq(address(onWrap), address(onSwap), "SpecDapp is not at one address on both forks");
        fhevm.selectFork(wrapId);
        (externalEuint64 inA, bytes memory proofA) = encryptUint64(A, address(onWrap), alice);
        (externalEuint64 inB, bytes memory proofB) = encryptUint64(B, address(onWrap), alice);

        vm.setSeed(RNG_SEED);
        Outcome[] memory w = _scenarioOps(onWrap, alice, inA, proofA, inB, proofB);
        fhevm.selectFork(swapId);
        vm.setSeed(RNG_SEED);
        Outcome[] memory s = _scenarioOps(onSwap, alice, inA, proofA, inB, proofB);
        emit log_named_uint("calls compared", w.length);
        _assertIso("ops", w, s);
    }

    function _deployOps() private returns (SpecDapp d) {
        d = new SpecDapp{salt: OPS_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
    }

    // The fork's state for the sequence: target, caller, and the handles later calls reuse.
    address private _t;
    address private _alice;
    bytes32 private _hA;
    bytes32 private _hB;
    bytes32 private _hLt;
    bytes32 private _hEq;

    /// @dev The sequence, on the active fork. Later calls use the handles earlier calls of the same fork returned.
    function _scenarioOps(
        SpecDapp d,
        address alice,
        externalEuint64 inA,
        bytes memory proofA,
        externalEuint64 inB,
        bytes memory proofB
    ) private returns (Outcome[] memory r) {
        delete _ops;
        _t = address(d);
        _alice = alice;
        _hA = _op("in64(A)", abi.encodeCall(SpecDapp.in64, (inA, proofA)));
        _hB = _op("in64(B)", abi.encodeCall(SpecDapp.in64, (inB, proofB)));
        _binaryOps();
        _scalarOps();
        _unaryOps();
        _booleansAndTrivial();
        _randomOps();
        r = _ops;
    }

    function _binaryOps() private {
        uint8[14] memory ops = [
            SpecOps.ADD,
            SpecOps.SUB,
            SpecOps.MUL,
            SpecOps.AND,
            SpecOps.OR,
            SpecOps.XOR,
            SpecOps.MIN,
            SpecOps.MAX,
            SpecOps.EQ,
            SpecOps.NE,
            SpecOps.GE,
            SpecOps.GT,
            SpecOps.LE,
            SpecOps.LT
        ];
        for (uint256 i; i < ops.length; ++i) {
            bytes32 h = _op(
                string.concat("op64 ", vm.toString(ops[i])),
                abi.encodeCall(SpecDapp.op64, (ops[i], _e64(_hA), _e64(_hB)))
            );
            if (ops[i] == SpecOps.LT) _hLt = h;
            if (ops[i] == SpecOps.EQ) _hEq = h;
        }
    }

    function _scalarOps() private {
        uint8[6] memory ops = [SpecOps.DIV, SpecOps.REM, SpecOps.SHL, SpecOps.SHR, SpecOps.ROTL, SpecOps.ROTR];
        for (uint256 i; i < ops.length; ++i) {
            _op(
                string.concat("op64Scalar ", vm.toString(ops[i])),
                abi.encodeCall(SpecDapp.op64Scalar, (ops[i], _e64(_hA), 7))
            );
        }
    }

    function _unaryOps() private {
        uint8[7] memory ops = [
            SpecOps.NEG,
            SpecOps.NOT,
            SpecOps.AS_UINT8,
            SpecOps.AS_UINT16,
            SpecOps.AS_UINT32,
            SpecOps.AS_UINT128,
            SpecOps.AS_BOOL
        ];
        for (uint256 i; i < ops.length; ++i) {
            _op(string.concat("unary64 ", vm.toString(ops[i])), abi.encodeCall(SpecDapp.unary64, (ops[i], _e64(_hA))));
        }
    }

    function _booleansAndTrivial() private {
        _op("select64(lt, a, b)", abi.encodeCall(SpecDapp.select64, (_eb(_hLt), _e64(_hA), _e64(_hB))));
        _op("opBool AND(lt, eq)", abi.encodeCall(SpecDapp.opBool, (SpecOps.AND, _eb(_hLt), _eb(_hEq))));
        _op("opBool NOT(lt)", abi.encodeCall(SpecDapp.opBool, (SpecOps.NOT, _eb(_hLt), _eb(_hLt))));
        _op("boolToUint64(lt)", abi.encodeCall(SpecDapp.boolToUint64, (_eb(_hLt))));
        bytes32 e8 = _op("as8(3)", abi.encodeCall(SpecDapp.as8, (3)));
        _op("as64(42)", abi.encodeCall(SpecDapp.as64, (42)));
        _op("asBool(true)", abi.encodeCall(SpecDapp.asBool, (true)));
        _op("asAddr", abi.encodeCall(SpecDapp.asAddr, (address(0xBEEF))));
        _op("as256", abi.encodeCall(SpecDapp.as256, (type(uint256).max - 1)));
        _op("shift64 SHL(a, e8)", abi.encodeCall(SpecDapp.shift64, (SpecOps.SHL, _e64(_hA), _e8(e8))));
    }

    function _randomOps() private {
        _op("randBool", abi.encodeCall(SpecDapp.randBool, ()));
        _op("rand8", abi.encodeCall(SpecDapp.rand8, ()));
        _op("rand8Bounded(16)", abi.encodeCall(SpecDapp.rand8Bounded, (16)));
        _op("rand64", abi.encodeCall(SpecDapp.rand64, ()));
        _op("rand64Bounded(1024)", abi.encodeCall(SpecDapp.rand64Bounded, (1024)));
        _op("rand128", abi.encodeCall(SpecDapp.rand128, ()));
        _op("rand256", abi.encodeCall(SpecDapp.rand256, ()));
    }

    function _e64(bytes32 h) private pure returns (euint64) {
        return euint64.wrap(h);
    }

    function _e8(bytes32 h) private pure returns (euint8) {
        return euint8.wrap(h);
    }

    function _eb(bytes32 h) private pure returns (ebool) {
        return ebool.wrap(h);
    }

    function _op(string memory label, bytes memory data) private returns (bytes32) {
        Outcome memory o = _recordAt(_t, label, _alice, data);
        _ops.push(o);
        return o.result;
    }
}
