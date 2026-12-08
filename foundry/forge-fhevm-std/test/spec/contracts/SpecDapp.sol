// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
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

/// Operation codes shared by the spec tests and `SpecDapp`.
library SpecOps {
    uint8 internal constant ADD = 0;
    uint8 internal constant SUB = 1;
    uint8 internal constant MUL = 2;
    uint8 internal constant AND = 3;
    uint8 internal constant OR = 4;
    uint8 internal constant XOR = 5;
    uint8 internal constant MIN = 6;
    uint8 internal constant MAX = 7;
    uint8 internal constant DIV = 8;
    uint8 internal constant REM = 9;
    uint8 internal constant EQ = 10;
    uint8 internal constant NE = 11;
    uint8 internal constant GE = 12;
    uint8 internal constant GT = 13;
    uint8 internal constant LE = 14;
    uint8 internal constant LT = 15;
    uint8 internal constant SHL = 20;
    uint8 internal constant SHR = 21;
    uint8 internal constant ROTL = 22;
    uint8 internal constant ROTR = 23;
    uint8 internal constant NEG = 30;
    uint8 internal constant NOT = 31;
    uint8 internal constant AS_UINT8 = 32;
    uint8 internal constant AS_UINT16 = 33;
    uint8 internal constant AS_UINT32 = 34;
    uint8 internal constant AS_UINT128 = 35;
    uint8 internal constant AS_BOOL = 36;
}

/// Helper dApp for the spec tests, compiled with the installed the fhevm/solidity package (S = 0.13).
/// It names its stack explicitly (the three addresses the test passes, normally `fhevm.protocol()`), so the same
/// contract runs in memory and on a fork whatever the `ZamaConfig` profile.
/// Every encrypted result is allowed to the dApp and to the caller.
contract SpecDapp {
    uint256 public plain;

    constructor(address acl, address executor, address kmsVerifier) {
        FHE.setCoprocessor(CoprocessorConfig(acl, executor, kmsVerifier));
    }

    // ----------------------------------------------------------------- inputs (FHE.fromExternal)

    function inBool(externalEbool x, bytes calldata proof) external returns (ebool r) {
        r = FHE.fromExternal(x, proof);
        _kBool(r);
    }

    function in8(externalEuint8 x, bytes calldata proof) external returns (euint8 r) {
        r = FHE.fromExternal(x, proof);
        _k8(r);
    }

    function in16(externalEuint16 x, bytes calldata proof) external returns (euint16 r) {
        r = FHE.fromExternal(x, proof);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function in32(externalEuint32 x, bytes calldata proof) external returns (euint32 r) {
        r = FHE.fromExternal(x, proof);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function in64(externalEuint64 x, bytes calldata proof) external returns (euint64 r) {
        r = FHE.fromExternal(x, proof);
        _k64(r);
    }

    function in128(externalEuint128 x, bytes calldata proof) external returns (euint128 r) {
        r = FHE.fromExternal(x, proof);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function in256(externalEuint256 x, bytes calldata proof) external returns (euint256 r) {
        r = FHE.fromExternal(x, proof);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function inAddr(externalEaddress x, bytes calldata proof) external returns (eaddress r) {
        r = FHE.fromExternal(x, proof);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    // ----------------------------------------------------------------- public decryption

    function pubBool(ebool h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub8(euint8 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub16(euint16 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub32(euint32 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub64(euint64 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub128(euint128 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pub256(euint256 h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function pubAddr(eaddress h) external {
        FHE.makePubliclyDecryptable(h);
    }

    function checkSigs(bytes32[] calldata handles, bytes calldata cleartexts, bytes calldata proof) external {
        FHE.checkSignatures(handles, cleartexts, proof);
    }

    // ----------------------------------------------------------------- euint64 operations

    function add64(euint64 a, euint64 b) external returns (euint64 r) {
        r = FHE.add(a, b);
        _k64(r);
    }

    function op64(uint8 op, euint64 a, euint64 b) external returns (bytes32) {
        if (op == SpecOps.ADD) return _k64(FHE.add(a, b));
        if (op == SpecOps.SUB) return _k64(FHE.sub(a, b));
        if (op == SpecOps.MUL) return _k64(FHE.mul(a, b));
        if (op == SpecOps.AND) return _k64(FHE.and(a, b));
        if (op == SpecOps.OR) return _k64(FHE.or(a, b));
        if (op == SpecOps.XOR) return _k64(FHE.xor(a, b));
        if (op == SpecOps.MIN) return _k64(FHE.min(a, b));
        if (op == SpecOps.MAX) return _k64(FHE.max(a, b));
        if (op == SpecOps.EQ) return _kBool(FHE.eq(a, b));
        if (op == SpecOps.NE) return _kBool(FHE.ne(a, b));
        if (op == SpecOps.GE) return _kBool(FHE.ge(a, b));
        if (op == SpecOps.GT) return _kBool(FHE.gt(a, b));
        if (op == SpecOps.LE) return _kBool(FHE.le(a, b));
        if (op == SpecOps.LT) return _kBool(FHE.lt(a, b));
        revert("SpecDapp: unknown op");
    }

    function op64Scalar(uint8 op, euint64 a, uint64 b) external returns (bytes32) {
        if (op == SpecOps.ADD) return _k64(FHE.add(a, b));
        if (op == SpecOps.SUB) return _k64(FHE.sub(a, b));
        if (op == SpecOps.MUL) return _k64(FHE.mul(a, b));
        if (op == SpecOps.DIV) return _k64(FHE.div(a, b));
        if (op == SpecOps.REM) return _k64(FHE.rem(a, b));
        if (op == SpecOps.AND) return _k64(FHE.and(a, b));
        if (op == SpecOps.OR) return _k64(FHE.or(a, b));
        if (op == SpecOps.XOR) return _k64(FHE.xor(a, b));
        if (op == SpecOps.MIN) return _k64(FHE.min(a, b));
        if (op == SpecOps.MAX) return _k64(FHE.max(a, b));
        if (op == SpecOps.EQ) return _kBool(FHE.eq(a, b));
        if (op == SpecOps.NE) return _kBool(FHE.ne(a, b));
        if (op == SpecOps.GE) return _kBool(FHE.ge(a, b));
        if (op == SpecOps.GT) return _kBool(FHE.gt(a, b));
        if (op == SpecOps.LE) return _kBool(FHE.le(a, b));
        if (op == SpecOps.LT) return _kBool(FHE.lt(a, b));
        if (op == SpecOps.SHL) return _k64(FHE.shl(a, uint8(b)));
        if (op == SpecOps.SHR) return _k64(FHE.shr(a, uint8(b)));
        if (op == SpecOps.ROTL) return _k64(FHE.rotl(a, uint8(b)));
        if (op == SpecOps.ROTR) return _k64(FHE.rotr(a, uint8(b)));
        revert("SpecDapp: unknown op");
    }

    function shift64(uint8 op, euint64 a, euint8 b) external returns (bytes32) {
        if (op == SpecOps.SHL) return _k64(FHE.shl(a, b));
        if (op == SpecOps.SHR) return _k64(FHE.shr(a, b));
        if (op == SpecOps.ROTL) return _k64(FHE.rotl(a, b));
        if (op == SpecOps.ROTR) return _k64(FHE.rotr(a, b));
        revert("SpecDapp: unknown op");
    }

    function unary64(uint8 op, euint64 a) external returns (bytes32) {
        if (op == SpecOps.NEG) return _k64(FHE.neg(a));
        if (op == SpecOps.NOT) return _k64(FHE.not(a));
        if (op == SpecOps.AS_UINT8) return _k8(FHE.asEuint8(a));
        if (op == SpecOps.AS_UINT16) {
            euint16 r16 = FHE.asEuint16(a);
            FHE.allowThis(r16);
            FHE.allow(r16, msg.sender);
            return euint16.unwrap(r16);
        }
        if (op == SpecOps.AS_UINT32) {
            euint32 r32 = FHE.asEuint32(a);
            FHE.allowThis(r32);
            FHE.allow(r32, msg.sender);
            return euint32.unwrap(r32);
        }
        if (op == SpecOps.AS_UINT128) {
            euint128 r128 = FHE.asEuint128(a);
            FHE.allowThis(r128);
            FHE.allow(r128, msg.sender);
            return euint128.unwrap(r128);
        }
        if (op == SpecOps.AS_BOOL) return _kBool(FHE.asEbool(a));
        revert("SpecDapp: unknown op");
    }

    function select64(ebool c, euint64 a, euint64 b) external returns (euint64 r) {
        r = FHE.select(c, a, b);
        _k64(r);
    }

    function boolToUint64(ebool a) external returns (euint64 r) {
        r = FHE.asEuint64(a);
        _k64(r);
    }

    // ----------------------------------------------------------------- ebool, eaddress, euint256, euint8

    function opBool(uint8 op, ebool a, ebool b) external returns (ebool r) {
        if (op == SpecOps.AND) r = FHE.and(a, b);
        else if (op == SpecOps.OR) r = FHE.or(a, b);
        else if (op == SpecOps.XOR) r = FHE.xor(a, b);
        else if (op == SpecOps.NOT) r = FHE.not(a);
        else revert("SpecDapp: unknown op");
        _kBool(r);
    }

    function opAddr(uint8 op, eaddress a, eaddress b) external returns (ebool r) {
        if (op == SpecOps.EQ) r = FHE.eq(a, b);
        else if (op == SpecOps.NE) r = FHE.ne(a, b);
        else revert("SpecDapp: unknown op");
        _kBool(r);
    }

    function eqAddrScalar(eaddress a, address b) external returns (ebool r) {
        r = FHE.eq(a, b);
        _kBool(r);
    }

    function op256(uint8 op, euint256 a, euint256 b) external returns (bytes32) {
        if (op == SpecOps.EQ) return _kBool(FHE.eq(a, b));
        if (op == SpecOps.NE) return _kBool(FHE.ne(a, b));
        euint256 r;
        if (op == SpecOps.AND) r = FHE.and(a, b);
        else if (op == SpecOps.OR) r = FHE.or(a, b);
        else if (op == SpecOps.XOR) r = FHE.xor(a, b);
        else revert("SpecDapp: unknown op");
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
        return euint256.unwrap(r);
    }

    function op8(uint8 op, euint8 a, euint8 b) external returns (euint8 r) {
        if (op == SpecOps.ADD) r = FHE.add(a, b);
        else if (op == SpecOps.SUB) r = FHE.sub(a, b);
        else if (op == SpecOps.MUL) r = FHE.mul(a, b);
        else if (op == SpecOps.AND) r = FHE.and(a, b);
        else revert("SpecDapp: unknown op");
        _k8(r);
    }

    function op8Scalar(uint8 op, euint8 a, uint8 b) external returns (euint8 r) {
        if (op == SpecOps.ADD) r = FHE.add(a, b);
        else if (op == SpecOps.SUB) r = FHE.sub(a, b);
        else if (op == SpecOps.MUL) r = FHE.mul(a, b);
        else if (op == SpecOps.SHL) r = FHE.shl(a, b);
        else if (op == SpecOps.SHR) r = FHE.shr(a, b);
        else revert("SpecDapp: unknown op");
        _k8(r);
    }

    // ----------------------------------------------------------------- trivial encryption

    function asBool(bool v) external returns (ebool r) {
        r = FHE.asEbool(v);
        _kBool(r);
    }

    function as8(uint8 v) external returns (euint8 r) {
        r = FHE.asEuint8(v);
        _k8(r);
    }

    function as16(uint16 v) external returns (euint16 r) {
        r = FHE.asEuint16(v);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function as32(uint32 v) external returns (euint32 r) {
        r = FHE.asEuint32(v);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function as64(uint64 v) external returns (euint64 r) {
        r = FHE.asEuint64(v);
        _k64(r);
    }

    function as128(uint128 v) external returns (euint128 r) {
        r = FHE.asEuint128(v);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function as256(uint256 v) external returns (euint256 r) {
        r = FHE.asEuint256(v);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function asAddr(address v) external returns (eaddress r) {
        r = FHE.asEaddress(v);
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    // ----------------------------------------------------------------- random

    function randBool() external returns (ebool r) {
        r = FHE.randEbool();
        _kBool(r);
    }

    function rand8() external returns (euint8 r) {
        r = FHE.randEuint8();
        _k8(r);
    }

    function rand8Bounded(uint8 upperBound) external returns (euint8 r) {
        r = FHE.randEuint8(upperBound);
        _k8(r);
    }

    function rand16() external returns (euint16 r) {
        r = FHE.randEuint16();
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function rand32() external returns (euint32 r) {
        r = FHE.randEuint32();
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function rand64() external returns (euint64 r) {
        r = FHE.randEuint64();
        _k64(r);
    }

    function rand64Bounded(uint64 upperBound) external returns (euint64 r) {
        r = FHE.randEuint64(upperBound);
        _k64(r);
    }

    function rand128() external returns (euint128 r) {
        r = FHE.randEuint128();
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    function rand256() external returns (euint256 r) {
        r = FHE.randEuint256();
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
    }

    // ----------------------------------------------------------------- plain storage

    function setPlain(uint256 v) external {
        plain = v;
    }

    // ----------------------------------------------------------------- internals

    function _k64(euint64 r) private returns (bytes32) {
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
        return euint64.unwrap(r);
    }

    function _k8(euint8 r) private returns (bytes32) {
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
        return euint8.unwrap(r);
    }

    function _kBool(ebool r) private returns (bytes32) {
        FHE.allowThis(r);
        FHE.allow(r, msg.sender);
        return ebool.unwrap(r);
    }
}
