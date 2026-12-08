// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {
    euint8,
    euint256,
    eaddress,
    externalEbool,
    externalEuint8,
    externalEuint16,
    externalEuint32,
    externalEuint128,
    externalEuint256,
    externalEaddress
} from "encrypted-types/EncryptedTypes.sol";
import {IFHEVMExecutor} from "../../../pkg/src/_host/_internal/interfaces/IFHEVMExecutor.sol";
import {SpecDapp, SpecOps} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 5, batch 5g (owner, 2026-12-07: cover the types 5a left out): inputs of every type, `SpecDapp`'s
/// operations on `euint8`, `euint256` and `eaddress`, the executor's operations on `euint16`, `euint32` and
/// `euint128` (called directly, by a caller the ACL allows), and random draws of `euint16` and `euint32`, on two
/// forks of the target. NOT written blind.
contract WrapIsoTypesTest is WrapIsoBase {
    bytes32 private constant TYPES_SALT = keccak256("fp8.wrap-iso.types");
    /// @dev Random cleartexts come from forge's random stream: each mode starts its run from this seed.
    uint256 private constant RNG_SEED = 8;
    uint8 private constant A8 = 200;
    uint8 private constant B8 = 9;
    uint16 private constant A16 = 60_000;
    uint16 private constant B16 = 7;
    uint32 private constant A32 = 4_000_000_000;
    uint32 private constant B32 = 13;
    uint128 private constant A128 = uint128(1) << 100;
    uint128 private constant B128 = 3;
    uint256 private constant A256 = type(uint256).max - 5;
    uint256 private constant B256 = 5;

    /// @dev One encrypted input: the `SpecDapp` function that takes it, its handle and its proof.
    struct Input {
        string label;
        bytes4 selector;
        bytes32 handle;
        bytes proof;
    }

    Input[] private _inputs;
    Outcome[] private _rec;
    address private _alice;
    SpecDapp private _d;
    /// @dev The handles the inputs gave on the active fork, in the order of `_inputs`.
    bytes32[] private _h;

    function test_everyTypeIsTheSameInBothModes() public {
        (bool live, uint256 b) = _isoTarget();
        if (!live) return;
        (uint256 wrapId, uint256 swapId) = _twoForks(b);
        _alice = makeAddr("isoTypesAlice");
        SpecDapp onWrap = _deploy();
        fhevm.selectFork(swapId);
        SpecDapp onSwap = _deploy();
        assertEq(address(onWrap), address(onSwap), "SpecDapp is not at one address on both forks");
        fhevm.selectFork(wrapId);
        _encryptAll(address(onWrap));

        vm.setSeed(RNG_SEED);
        Outcome[] memory w = _scenario(onWrap);
        fhevm.selectFork(swapId);
        vm.setSeed(RNG_SEED);
        Outcome[] memory s = _scenario(onSwap);
        emit log_named_uint("calls compared", w.length);
        _checkExpected(w);
        _assertIso("types", w, s);
    }

    function _deploy() private returns (SpecDapp d) {
        d = new SpecDapp{salt: TYPES_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
    }

    // -- Inputs, encrypted once and sent to both forks ----------------------------------------------------------------

    function _encryptAll(address d) private {
        delete _inputs;
        bytes32 h;
        bytes memory p;
        (h, p) = _e8(A8, d);
        _add("in8(A8)", SpecDapp.in8.selector, h, p);
        (h, p) = _e8(B8, d);
        _add("in8(B8)", SpecDapp.in8.selector, h, p);
        (h, p) = _e16(A16, d);
        _add("in16(A16)", SpecDapp.in16.selector, h, p);
        (h, p) = _e16(B16, d);
        _add("in16(B16)", SpecDapp.in16.selector, h, p);
        (h, p) = _e32(A32, d);
        _add("in32(A32)", SpecDapp.in32.selector, h, p);
        (h, p) = _e32(B32, d);
        _add("in32(B32)", SpecDapp.in32.selector, h, p);
        (h, p) = _e128(A128, d);
        _add("in128(A128)", SpecDapp.in128.selector, h, p);
        (h, p) = _e128(B128, d);
        _add("in128(B128)", SpecDapp.in128.selector, h, p);
        (h, p) = _e256(A256, d);
        _add("in256(A256)", SpecDapp.in256.selector, h, p);
        (h, p) = _e256(B256, d);
        _add("in256(B256)", SpecDapp.in256.selector, h, p);
        (h, p) = _eAddr(_alice, d);
        _add("inAddr(alice)", SpecDapp.inAddr.selector, h, p);
        (h, p) = _eAddr(address(0xBEEF), d);
        _add("inAddr(0xBEEF)", SpecDapp.inAddr.selector, h, p);
        (h, p) = _eBool(true, d);
        _add("inBool(true)", SpecDapp.inBool.selector, h, p);
    }

    function _add(string memory label, bytes4 selector, bytes32 handle, bytes memory proof) private {
        _inputs.push(Input({label: label, selector: selector, handle: handle, proof: proof}));
    }

    // Indexes into `_h`, in the order `_encryptAll` adds the inputs.
    uint256 private constant I8 = 0;
    uint256 private constant I16 = 2;
    uint256 private constant I32 = 4;
    uint256 private constant I128 = 6;
    uint256 private constant I256 = 8;
    uint256 private constant IADDR = 10;
    uint256 private constant IBOOL = 12;

    // -- The sequence, on the active fork ---------------------------------------------------------------------------

    function _scenario(SpecDapp d) private returns (Outcome[] memory r) {
        delete _rec;
        delete _h;
        _d = d;
        for (uint256 i; i < _inputs.length; ++i) {
            Input memory input = _inputs[i];
            _h.push(_at(address(d), input.label, abi.encodeWithSelector(input.selector, input.handle, input.proof)));
        }
        _ops8();
        _ops256AndAddr();
        _executorOps("euint16", _h[I16], _h[I16 + 1]);
        _executorOps("euint32", _h[I32], _h[I32 + 1]);
        _executorOps("euint128", _h[I128], _h[I128 + 1]);
        _at(address(d), "rand16", abi.encodeCall(SpecDapp.rand16, ()));
        _at(address(d), "rand32", abi.encodeCall(SpecDapp.rand32, ()));
        // The full list again on euint8 (all supported), euint256 and ebool (some refused with UnsupportedType).
        _executorOps("euint8", _h[I8], _h[I8 + 1]);
        _executorOps("euint256", _h[I256], _h[I256 + 1]);
        _executorOps("ebool", _h[IBOOL], _h[IBOOL]);
        r = _rec;
    }

    function _ops8() private {
        euint8 a = euint8.wrap(_h[I8]);
        euint8 b = euint8.wrap(_h[I8 + 1]);
        uint8[4] memory ops = [SpecOps.ADD, SpecOps.SUB, SpecOps.MUL, SpecOps.AND];
        for (uint256 i; i < ops.length; ++i) {
            _at(address(_d), string.concat("op8 ", vm.toString(ops[i])), abi.encodeCall(SpecDapp.op8, (ops[i], a, b)));
        }
        uint8[5] memory scalar = [SpecOps.ADD, SpecOps.SUB, SpecOps.MUL, SpecOps.SHL, SpecOps.SHR];
        for (uint256 i; i < scalar.length; ++i) {
            _at(
                address(_d),
                string.concat("op8Scalar ", vm.toString(scalar[i])),
                abi.encodeCall(SpecDapp.op8Scalar, (scalar[i], a, 3))
            );
        }
    }

    function _ops256AndAddr() private {
        euint256 a = euint256.wrap(_h[I256]);
        euint256 b = euint256.wrap(_h[I256 + 1]);
        uint8[5] memory ops = [SpecOps.EQ, SpecOps.NE, SpecOps.AND, SpecOps.OR, SpecOps.XOR];
        for (uint256 i; i < ops.length; ++i) {
            _at(
                address(_d),
                string.concat("op256 ", vm.toString(ops[i])),
                abi.encodeCall(SpecDapp.op256, (ops[i], a, b))
            );
        }
        eaddress x = eaddress.wrap(_h[IADDR]);
        eaddress y = eaddress.wrap(_h[IADDR + 1]);
        _at(address(_d), "opAddr EQ", abi.encodeCall(SpecDapp.opAddr, (SpecOps.EQ, x, y)));
        _at(address(_d), "opAddr NE", abi.encodeCall(SpecDapp.opAddr, (SpecOps.NE, x, y)));
        _at(address(_d), "eqAddrScalar(alice)", abi.encodeCall(SpecDapp.eqAddrScalar, (x, _alice)));
    }

    /// @dev The executor's binary operations on two encrypted operands, its scalar-only ones with 3, and its unary
    /// ones, on `a` and `b`: 22 calls, in the order of `SUPPORTED_256` and `SUPPORTED_BOOL`.
    function _executorOps(string memory typeName, bytes32 a, bytes32 b) private {
        bytes4[14] memory binary = [
            IFHEVMExecutor.fheAdd.selector,
            IFHEVMExecutor.fheSub.selector,
            IFHEVMExecutor.fheMul.selector,
            IFHEVMExecutor.fheBitAnd.selector,
            IFHEVMExecutor.fheBitOr.selector,
            IFHEVMExecutor.fheBitXor.selector,
            IFHEVMExecutor.fheEq.selector,
            IFHEVMExecutor.fheNe.selector,
            IFHEVMExecutor.fheGe.selector,
            IFHEVMExecutor.fheGt.selector,
            IFHEVMExecutor.fheLe.selector,
            IFHEVMExecutor.fheLt.selector,
            IFHEVMExecutor.fheMin.selector,
            IFHEVMExecutor.fheMax.selector
        ];
        for (uint256 k; k < binary.length; ++k) {
            _at(
                entry.fhevmExecutor,
                string.concat(typeName, " ", vm.toString(binary[k])),
                abi.encodeWithSelector(binary[k], a, b, bytes1(0x00))
            );
        }
        bytes4[6] memory scalar = [
            IFHEVMExecutor.fheDiv.selector,
            IFHEVMExecutor.fheRem.selector,
            IFHEVMExecutor.fheShl.selector,
            IFHEVMExecutor.fheShr.selector,
            IFHEVMExecutor.fheRotl.selector,
            IFHEVMExecutor.fheRotr.selector
        ];
        for (uint256 k; k < scalar.length; ++k) {
            _at(
                entry.fhevmExecutor,
                string.concat(typeName, " scalar ", vm.toString(scalar[k])),
                abi.encodeWithSelector(scalar[k], a, bytes32(uint256(3)), bytes1(0x01))
            );
        }
        _at(entry.fhevmExecutor, string.concat(typeName, " fheNeg"), abi.encodeCall(IFHEVMExecutor.fheNeg, (a)));
        _at(entry.fhevmExecutor, string.concat(typeName, " fheNot"), abi.encodeCall(IFHEVMExecutor.fheNot, (a)));
    }

    /// @dev Which of the 22 calls of `_executorOps` the executor supports on euint256 and on ebool: add, sub, mul,
    /// and, or, xor, eq, ne, ge, gt, le, lt, min, max; div, rem, shl, shr, rotl, rotr (scalar); neg, not.
    uint24 private constant SUPPORTED_256 = 0x07C03F; // and, or, xor, eq, ne; shl, shr, rotl, rotr; neg, not
    uint24 private constant SUPPORTED_BOOL = 0x07C001; // and, or, xor, eq, ne; not
    bytes4 private constant UNSUPPORTED_TYPE = bytes4(keccak256("UnsupportedType()"));
    uint256 private constant EXECUTOR_OPS = 22;
    /// @dev Where the full list on euint8 starts: 13 inputs, 9 op8, 8 op256 and eaddress, 3 x 22, 2 random draws.
    uint256 private constant FULL_LIST_8 = 98;

    /// @dev What both modes must give, beyond agreeing: every call before the full lists succeeds, with a sample of
    /// cleartexts; on euint8 every call succeeds; on euint256 and ebool, a call succeeds exactly when the executor
    /// supports it, and is refused with `UnsupportedType` otherwise.
    function _checkExpected(Outcome[] memory w) private pure {
        require(w.length == FULL_LIST_8 + 3 * EXECUTOR_OPS, "not the expected number of calls");
        for (uint256 k; k < EXECUTOR_OPS; ++k) {
            _expectSupport(w[FULL_LIST_8 + EXECUTOR_OPS + k], (SUPPORTED_256 >> (EXECUTOR_OPS - 1 - k)) & 1 == 1);
            _expectSupport(w[FULL_LIST_8 + 2 * EXECUTOR_OPS + k], (SUPPORTED_BOOL >> (EXECUTOR_OPS - 1 - k)) & 1 == 1);
        }
        for (uint256 i; i < FULL_LIST_8 + EXECUTOR_OPS; ++i) {
            require(w[i].ok, string.concat(w[i].label, ": refused"));
            require(w[i].hasPlaintext, string.concat(w[i].label, ": no cleartext recorded"));
        }
        uint256 n = 13; // the inputs
        require(w[n].plaintext == uint8(A8 + B8), "op8 ADD");
        require(w[n + 2].plaintext == uint8(uint256(A8) * B8), "op8 MUL wraps");
        require(w[n + 7].plaintext == uint8(uint256(A8) << 3), "op8Scalar SHL wraps");
        n += 9;
        require(w[n].plaintext == 0 && w[n + 1].plaintext == 1, "op256 EQ / NE");
        require(w[n + 5].plaintext == 0 && w[n + 7].plaintext == 1, "opAddr EQ / eqAddrScalar(alice)");
        n += 8;
        require(w[n].plaintext == A16 + B16, "euint16 fheAdd");
        n += 22;
        require(w[n].plaintext == uint32(uint256(A32) + B32), "euint32 fheAdd");
        n += 22;
        require(w[n].plaintext == A128 + B128, "euint128 fheAdd");
    }

    function _expectSupport(Outcome memory o, bool supported) private pure {
        if (supported) {
            require(o.ok && o.hasPlaintext, string.concat(o.label, ": refused, but supported"));
        } else {
            require(!o.ok && bytes4(o.revertData) == UNSUPPORTED_TYPE, string.concat(o.label, ": not UnsupportedType"));
        }
    }

    // -- Recording and encryption helpers ---------------------------------------------------------------------------

    function _at(address target, string memory label, bytes memory data) private returns (bytes32) {
        Outcome memory o = _recordAt(target, label, _alice, data);
        _rec.push(o);
        return o.result;
    }

    function _e8(uint8 v, address d) private returns (bytes32, bytes memory p) {
        externalEuint8 h;
        (h, p) = encryptUint8(v, d, _alice);
        return (externalEuint8.unwrap(h), p);
    }

    function _e16(uint16 v, address d) private returns (bytes32, bytes memory p) {
        externalEuint16 h;
        (h, p) = encryptUint16(v, d, _alice);
        return (externalEuint16.unwrap(h), p);
    }

    function _e32(uint32 v, address d) private returns (bytes32, bytes memory p) {
        externalEuint32 h;
        (h, p) = encryptUint32(v, d, _alice);
        return (externalEuint32.unwrap(h), p);
    }

    function _e128(uint128 v, address d) private returns (bytes32, bytes memory p) {
        externalEuint128 h;
        (h, p) = encryptUint128(v, d, _alice);
        return (externalEuint128.unwrap(h), p);
    }

    function _e256(uint256 v, address d) private returns (bytes32, bytes memory p) {
        externalEuint256 h;
        (h, p) = encryptUint256(v, d, _alice);
        return (externalEuint256.unwrap(h), p);
    }

    function _eAddr(address v, address d) private returns (bytes32, bytes memory p) {
        externalEaddress h;
        (h, p) = encryptAddress(v, d, _alice);
        return (externalEaddress.unwrap(h), p);
    }

    function _eBool(bool v, address d) private returns (bytes32, bytes memory p) {
        externalEbool h;
        (h, p) = encryptBool(v, d, _alice);
        return (externalEbool.unwrap(h), p);
    }
}
