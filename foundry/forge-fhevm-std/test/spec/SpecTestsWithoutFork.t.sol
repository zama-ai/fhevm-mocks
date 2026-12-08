// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {EncryptedInput, TypedValue} from "../../pkg/src/TestFhevm.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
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
import {SpecBase} from "./SpecBase.sol";
import {SpecDapp, SpecOps} from "./contracts/SpecDapp.sol";

/// Spec cases of catalog section 1 (R_mem, B2) and section 4 (table C without a fork, C5), test level `unit`.
/// S = 0.13 (the fhevm/solidity package 0.13.4), F = 0.14: C5 [D-C-MEM] applies ([R-TEST-NO-FORK]).
/// "IF the call succeeds THEN …" cases catch a revert of that call and assert only when it returns.
contract SpecTestsWithoutForkTest is SpecBase {
    SpecDapp internal dapp;

    uint256 internal constant MASK64 = type(uint64).max;
    uint64 internal constant A = 1_000_003;
    uint64 internal constant B = 997;
    uint64 internal constant S = 31;
    uint64 internal constant SH = 5;
    uint8 internal constant SH8 = 5;

    function setUp() public override {
        super.setUp();
        dapp = _specDeployDapp();
    }

    // =================================================================== section 1: run mode

    // M-001 — [T-MODE] 1, B2 [D-B-MEM]
    function test_noFork_embeddedStackIsCurrent() public view {
        assertFalse(fhevm.isForked(), "a test without a fork reports a fork");
        assertTrue(fhevm.hasProtocol(), "no current stack in R_mem");
        FhevmProtocolConfig memory p = fhevm.protocol();
        assertTrue(p.acl != address(0), "protocol().acl is zero in R_mem");
        assertTrue(p.executor != address(0), "protocol().executor is zero in R_mem");
        assertTrue(p.kmsVerifier != address(0), "protocol().kmsVerifier is zero in R_mem");
    }

    // =================================================================== section 4: C5 in R_mem

    // M-050 — C5 [D-C-MEM], [R-SDK-PROOFS], [R-TEST-NO-FORK]
    function test_forgeBuiltProofInFromExternal_isAcceptedAndCleartextRecorded() public {
        euint64 x = _specIn64(dapp, 7);
        assertEq(plaintextOf(x), 7, "recorded cleartext of the input != 7");
        assertTrue(hasPlaintext(x), "no recorded cleartext for the input");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (ebool)
    function test_encryptBoolEdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specInBool(dapp, false)), false, "ebool false");
        assertEq(plaintextOf(_specInBool(dapp, true)), true, "ebool true");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint8)
    function test_encryptUint8EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn8(dapp, 0)), 0, "euint8 0");
        assertEq(plaintextOf(_specIn8(dapp, 1)), 1, "euint8 1");
        assertEq(plaintextOf(_specIn8(dapp, type(uint8).max)), type(uint8).max, "euint8 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint16)
    function test_encryptUint16EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn16(dapp, 0)), 0, "euint16 0");
        assertEq(plaintextOf(_specIn16(dapp, 1)), 1, "euint16 1");
        assertEq(plaintextOf(_specIn16(dapp, type(uint16).max)), type(uint16).max, "euint16 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint32)
    function test_encryptUint32EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn32(dapp, 0)), 0, "euint32 0");
        assertEq(plaintextOf(_specIn32(dapp, 1)), 1, "euint32 1");
        assertEq(plaintextOf(_specIn32(dapp, type(uint32).max)), type(uint32).max, "euint32 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint64)
    function test_encryptUint64EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn64(dapp, 0)), 0, "euint64 0");
        assertEq(plaintextOf(_specIn64(dapp, 1)), 1, "euint64 1");
        assertEq(plaintextOf(_specIn64(dapp, type(uint64).max)), type(uint64).max, "euint64 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint128)
    function test_encryptUint128EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn128(dapp, 0)), 0, "euint128 0");
        assertEq(plaintextOf(_specIn128(dapp, 1)), 1, "euint128 1");
        assertEq(plaintextOf(_specIn128(dapp, type(uint128).max)), type(uint128).max, "euint128 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (euint256)
    function test_encryptUint256EdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specIn256(dapp, 0)), 0, "euint256 0");
        assertEq(plaintextOf(_specIn256(dapp, 1)), 1, "euint256 1");
        assertEq(plaintextOf(_specIn256(dapp, type(uint256).max)), type(uint256).max, "euint256 max");
    }

    // M-051 — C5, [R-SDK-PROOFS], [T-FHELIB] (eaddress)
    function test_encryptAddressEdgeValues_fromExternalAcceptedAndRecorded() public {
        assertEq(plaintextOf(_specInAddr(dapp, address(0))), address(0), "eaddress zero");
        assertEq(plaintextOf(_specInAddr(dapp, address(uint160(1)))), address(uint160(1)), "eaddress one");
        assertEq(plaintextOf(_specInAddr(dapp, address(type(uint160).max))), address(type(uint160).max), "eaddress max");
    }

    // ---- M-052: batch encryption, each handle through FHE.fromExternal with the shared proof

    function _specUseBool(EncryptedInput memory e, uint256 i) internal returns (ebool r) {
        externalEbool x = e.externalEboolAt(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.inBool(x, p);
    }

    function _specUse8(EncryptedInput memory e, uint256 i) internal returns (euint8 r) {
        externalEuint8 x = e.externalEuint8At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in8(x, p);
    }

    function _specUse16(EncryptedInput memory e, uint256 i) internal returns (euint16 r) {
        externalEuint16 x = e.externalEuint16At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in16(x, p);
    }

    function _specUse32(EncryptedInput memory e, uint256 i) internal returns (euint32 r) {
        externalEuint32 x = e.externalEuint32At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in32(x, p);
    }

    function _specUse64(EncryptedInput memory e, uint256 i) internal returns (euint64 r) {
        externalEuint64 x = e.externalEuint64At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in64(x, p);
    }

    function _specUse128(EncryptedInput memory e, uint256 i) internal returns (euint128 r) {
        externalEuint128 x = e.externalEuint128At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in128(x, p);
    }

    function _specUse256(EncryptedInput memory e, uint256 i) internal returns (euint256 r) {
        externalEuint256 x = e.externalEuint256At(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.in256(x, p);
    }

    function _specUseAddr(EncryptedInput memory e, uint256 i) internal returns (eaddress r) {
        externalEaddress x = e.externalEaddressAt(i);
        bytes memory p = e.inputProof();
        vm.prank(specUser);
        r = dapp.inAddr(x, p);
    }

    /// Takes in the eight-value input of `_specEightValues` (order: bool, u8, u16, u32, u64, u128, u256, address).
    function _specAssertEightTakenIn(EncryptedInput memory e) internal {
        assertEq(plaintextOf(_specUseBool(e, 0)), MIX_BOOL, "index 0 (ebool)");
        assertEq(plaintextOf(_specUse8(e, 1)), MIX_U8, "index 1 (euint8)");
        assertEq(plaintextOf(_specUse16(e, 2)), MIX_U16, "index 2 (euint16)");
        assertEq(plaintextOf(_specUse32(e, 3)), MIX_U32, "index 3 (euint32)");
        assertEq(plaintextOf(_specUse64(e, 4)), MIX_U64, "index 4 (euint64)");
        assertEq(plaintextOf(_specUse128(e, 5)), MIX_U128, "index 5 (euint128)");
        assertEq(plaintextOf(_specUse256(e, 6)), MIX_U256, "index 6 (euint256)");
        assertEq(plaintextOf(_specUseAddr(e, 7)), MIX_ADDR, "index 7 (eaddress)");
    }

    function _specEightValues() internal pure returns (TypedValue[] memory vs) {
        vs = new TypedValue[](8);
        vs[0] = tvBool(MIX_BOOL);
        vs[1] = tvUint8(MIX_U8);
        vs[2] = tvUint16(MIX_U16);
        vs[3] = tvUint32(MIX_U32);
        vs[4] = tvUint64(MIX_U64);
        vs[5] = tvUint128(MIX_U128);
        vs[6] = tvUint256(MIX_U256);
        vs[7] = tvAddress(MIX_ADDR);
    }

    // M-052 — C5, [R-SDK-PROOFS] (one TypedValue argument)
    function test_encryptValuesOneArgument_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e = encryptValues(tvUint8(201), address(dapp), specUser);
        assertEq(plaintextOf(_specUse8(e, 0)), 201, "index 0");
    }

    // M-052 — C5, [R-SDK-PROOFS] (two TypedValue arguments, mixed types)
    function test_encryptValuesTwoArguments_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e = encryptValues(tvBool(true), tvUint16(40_000), address(dapp), specUser);
        assertEq(plaintextOf(_specUseBool(e, 0)), true, "index 0");
        assertEq(plaintextOf(_specUse16(e, 1)), 40_000, "index 1");
    }

    // M-052 — C5, [R-SDK-PROOFS] (three TypedValue arguments, mixed types)
    function test_encryptValuesThreeArguments_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e =
            encryptValues(tvUint32(70_000), tvUint64(MIX_U64), tvAddress(MIX_ADDR), address(dapp), specUser);
        assertEq(plaintextOf(_specUse32(e, 0)), 70_000, "index 0");
        assertEq(plaintextOf(_specUse64(e, 1)), MIX_U64, "index 1");
        assertEq(plaintextOf(_specUseAddr(e, 2)), MIX_ADDR, "index 2");
    }

    // M-052 — C5, [R-SDK-PROOFS] (four TypedValue arguments, mixed types)
    function test_encryptValuesFourArguments_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e =
            encryptValues(tvUint128(MIX_U128), tvUint8(7), tvBool(false), tvUint256(MIX_U256), address(dapp), specUser);
        assertEq(plaintextOf(_specUse128(e, 0)), MIX_U128, "index 0");
        assertEq(plaintextOf(_specUse8(e, 1)), 7, "index 1");
        assertEq(plaintextOf(_specUseBool(e, 2)), false, "index 2");
        assertEq(plaintextOf(_specUse256(e, 3)), MIX_U256, "index 3");
    }

    // M-052 — C5, [R-SDK-PROOFS] (five TypedValue arguments, mixed types)
    function test_encryptValuesFiveArguments_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e = encryptValues(
            tvUint64(1), tvUint64(2), tvUint32(3), tvAddress(MIX_ADDR), tvUint16(5), address(dapp), specUser
        );
        assertEq(plaintextOf(_specUse64(e, 0)), 1, "index 0");
        assertEq(plaintextOf(_specUse64(e, 1)), 2, "index 1");
        assertEq(plaintextOf(_specUse32(e, 2)), 3, "index 2");
        assertEq(plaintextOf(_specUseAddr(e, 3)), MIX_ADDR, "index 3");
        assertEq(plaintextOf(_specUse16(e, 4)), 5, "index 4");
    }

    // M-052 — C5, [R-SDK-PROOFS] (array form, eight values)
    function test_encryptValuesArrayOfEight_fromExternalAcceptedAndRecorded() public {
        EncryptedInput memory e = encryptValues(_specEightValues(), address(dapp), specUser);
        _specAssertEightTakenIn(e);
    }

    // M-052 — C5, [R-SDK-PROOFS] (abi-bytes form `abi.encode(typeId, value, …)`, eight values)
    function test_encryptValuesAbiBytes_fromExternalAcceptedAndRecorded() public {
        TypedValue[] memory vs = _specEightValues();
        bytes memory pairs;
        for (uint256 i = 0; i < vs.length; i++) {
            pairs = bytes.concat(pairs, abi.encode(vs[i]._t, vs[i]._v));
        }
        EncryptedInput memory e = encryptValues(pairs, address(dapp), specUser);
        _specAssertEightTakenIn(e);
    }

    // ---- M-053, M-054: the examples of [R-SIMULATES] / [F-SOL-0134-CHECK]

    // M-053 — C5 [D-C-MEM], [R-SIMULATES] example, [T-MEANING]
    function test_addOfThreeAndFour_recordsSeven() public {
        euint64 a = _specIn64(dapp, 3);
        euint64 b = _specIn64(dapp, 4);
        try dapp.add64(a, b) returns (euint64 sum) {
            assertEq(plaintextOf(sum), 7, "FHE.add(3, 4) recorded != 7");
            assertTrue(hasPlaintext(sum), "FHE.add result has no recorded cleartext");
        } catch {}
    }

    // M-054 — C5, [F-SOL-0134-CHECK], [E-NEW-HOST-CALL], [R-SAME-MEANING]
    function test_andOfTwoEuint8FromSolidity0134_recordsBitwiseAnd() public {
        euint8 a = _specIn8(dapp, 0xCA);
        euint8 b = _specIn8(dapp, 0x5F);
        try dapp.op8(SpecOps.AND, a, b) returns (euint8 r) {
            assertEq(plaintextOf(r), 0xCA & 0x5F, "FHE.and(0xCA, 0x5F) recorded != 0x4A");
        } catch {}
    }

    // ---- M-055: FHELib(0.13), successful-call part of [R-SIMULATES] (a representative set, see the report)

    function _specCheck64(bytes32 r, uint256 expected, string memory what) internal {
        assertEq(uint256(plaintextOf(euint64.wrap(r))), expected, what);
    }

    function _specCheckBool(bytes32 r, bool expected, string memory what) internal {
        assertEq(plaintextOf(ebool.wrap(r)), expected, what);
    }

    function _specOp64(euint64 a, euint64 b, uint8 op, uint256 expected, bool isBool, string memory what) internal {
        try dapp.op64(op, a, b) returns (bytes32 r) {
            if (isBool) _specCheckBool(r, expected != 0, what);
            else _specCheck64(r, expected, what);
        } catch {}
    }

    function _specOp64Scalar(euint64 a, uint64 b, uint8 op, uint256 expected, bool isBool, string memory what)
        internal
    {
        try dapp.op64Scalar(op, a, b) returns (bytes32 r) {
            if (isBool) _specCheckBool(r, expected != 0, what);
            else _specCheck64(r, expected, what);
        } catch {}
    }

    function _specRotl64(uint256 v, uint256 n) internal pure returns (uint256) {
        return ((v << n) | (v >> (64 - n))) & MASK64;
    }

    function _specRotr64(uint256 v, uint256 n) internal pure returns (uint256) {
        return ((v >> n) | (v << (64 - n))) & MASK64;
    }

    // M-055 — C5, [T-FHELIB], [F-SOL-013], [R-SIMULATES] ACTIVE part (euint64, encrypted operands)
    function test_fheLibEuint64EncryptedOperands_meaningGivenAndRecorded() public {
        euint64 a = _specIn64(dapp, A);
        euint64 b = _specIn64(dapp, B);
        _specOp64(a, b, SpecOps.ADD, uint256(A) + B, false, "add");
        _specOp64(a, b, SpecOps.SUB, uint256(A) - B, false, "sub");
        _specOp64(a, b, SpecOps.MUL, uint256(A) * B, false, "mul");
        _specOp64(a, b, SpecOps.AND, uint256(A & B), false, "and");
        _specOp64(a, b, SpecOps.OR, uint256(A | B), false, "or");
        _specOp64(a, b, SpecOps.XOR, uint256(A ^ B), false, "xor");
        _specOp64(a, b, SpecOps.MIN, B, false, "min");
        _specOp64(a, b, SpecOps.MAX, A, false, "max");
        _specOp64(a, b, SpecOps.EQ, 0, true, "eq");
        _specOp64(a, b, SpecOps.NE, 1, true, "ne");
        _specOp64(a, b, SpecOps.GE, 1, true, "ge");
        _specOp64(a, b, SpecOps.GT, 1, true, "gt");
        _specOp64(a, b, SpecOps.LE, 0, true, "le");
        _specOp64(a, b, SpecOps.LT, 0, true, "lt");
        _specOp64(a, a, SpecOps.EQ, 1, true, "eq (same value)");
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (euint64, encrypted-scalar overloads)
    function test_fheLibEuint64ScalarOperands_meaningGivenAndRecorded() public {
        euint64 a = _specIn64(dapp, A);
        _specOp64Scalar(a, S, SpecOps.ADD, uint256(A) + S, false, "add scalar");
        _specOp64Scalar(a, S, SpecOps.SUB, uint256(A) - S, false, "sub scalar");
        _specOp64Scalar(a, S, SpecOps.MUL, uint256(A) * S, false, "mul scalar");
        _specOp64Scalar(a, S, SpecOps.DIV, uint256(A) / S, false, "div scalar");
        _specOp64Scalar(a, S, SpecOps.REM, uint256(A) % S, false, "rem scalar");
        _specOp64Scalar(a, S, SpecOps.AND, uint256(A & S), false, "and scalar");
        _specOp64Scalar(a, S, SpecOps.OR, uint256(A | S), false, "or scalar");
        _specOp64Scalar(a, S, SpecOps.XOR, uint256(A ^ S), false, "xor scalar");
        _specOp64Scalar(a, S, SpecOps.MIN, S, false, "min scalar");
        _specOp64Scalar(a, S, SpecOps.MAX, A, false, "max scalar");
        _specOp64Scalar(a, S, SpecOps.EQ, 0, true, "eq scalar");
        _specOp64Scalar(a, S, SpecOps.NE, 1, true, "ne scalar");
        _specOp64Scalar(a, S, SpecOps.GE, 1, true, "ge scalar");
        _specOp64Scalar(a, S, SpecOps.GT, 1, true, "gt scalar");
        _specOp64Scalar(a, S, SpecOps.LE, 0, true, "le scalar");
        _specOp64Scalar(a, S, SpecOps.LT, 0, true, "lt scalar");
        _specOp64Scalar(a, SH, SpecOps.SHL, (uint256(A) << SH) & MASK64, false, "shl scalar");
        _specOp64Scalar(a, SH, SpecOps.SHR, uint256(A) >> SH, false, "shr scalar");
        _specOp64Scalar(a, SH, SpecOps.ROTL, _specRotl64(A, SH), false, "rotl scalar");
        _specOp64Scalar(a, SH, SpecOps.ROTR, _specRotr64(A, SH), false, "rotr scalar");
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (euint64 shifted by an encrypted euint8)
    function test_fheLibEuint64EncryptedShifts_meaningGivenAndRecorded() public {
        euint64 a = _specIn64(dapp, A);
        euint8 n = _specIn8(dapp, SH8);
        uint8[4] memory ops = [SpecOps.SHL, SpecOps.SHR, SpecOps.ROTL, SpecOps.ROTR];
        uint256[4] memory expected =
            [(uint256(A) << SH) & MASK64, uint256(A) >> SH, _specRotl64(A, SH), _specRotr64(A, SH)];
        for (uint256 i = 0; i < 4; i++) {
            try dapp.shift64(ops[i], a, n) returns (bytes32 r) {
                _specCheck64(r, expected[i], "encrypted shift/rotate");
            } catch {}
        }
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (euint64 unary operations and casts)
    function test_fheLibEuint64UnaryAndCasts_meaningGivenAndRecorded() public {
        euint64 a = _specIn64(dapp, A);
        try dapp.unary64(SpecOps.NEG, a) returns (bytes32 r) {
            _specCheck64(r, (MASK64 + 1 - A) & MASK64, "neg");
        } catch {}
        try dapp.unary64(SpecOps.NOT, a) returns (bytes32 r) {
            _specCheck64(r, MASK64 ^ A, "not");
        } catch {}
        try dapp.unary64(SpecOps.AS_UINT8, a) returns (bytes32 r) {
            assertEq(uint256(plaintextOf(euint8.wrap(r))), uint256(A) & 0xff, "asEuint8");
        } catch {}
        try dapp.unary64(SpecOps.AS_UINT16, a) returns (bytes32 r) {
            assertEq(uint256(plaintextOf(euint16.wrap(r))), uint256(A) & 0xffff, "asEuint16");
        } catch {}
        try dapp.unary64(SpecOps.AS_UINT32, a) returns (bytes32 r) {
            assertEq(uint256(plaintextOf(euint32.wrap(r))), uint256(A), "asEuint32");
        } catch {}
        try dapp.unary64(SpecOps.AS_UINT128, a) returns (bytes32 r) {
            assertEq(uint256(plaintextOf(euint128.wrap(r))), uint256(A), "asEuint128");
        } catch {}
        try dapp.unary64(SpecOps.AS_BOOL, a) returns (bytes32 r) {
            _specCheckBool(r, true, "asEbool");
        } catch {}
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (select, ebool → euint64)
    function test_fheLibSelectAndBoolCast_meaningGivenAndRecorded() public {
        euint64 a = _specIn64(dapp, A);
        euint64 b = _specIn64(dapp, B);
        ebool yes = _specInBool(dapp, true);
        ebool no = _specInBool(dapp, false);
        try dapp.select64(yes, a, b) returns (euint64 r) {
            assertEq(plaintextOf(r), A, "select(true, a, b)");
        } catch {}
        try dapp.select64(no, a, b) returns (euint64 r) {
            assertEq(plaintextOf(r), B, "select(false, a, b)");
        } catch {}
        try dapp.boolToUint64(yes) returns (euint64 r) {
            assertEq(plaintextOf(r), 1, "asEuint64(true)");
        } catch {}
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (ebool operations)
    function test_fheLibEboolOperations_meaningGivenAndRecorded() public {
        ebool yes = _specInBool(dapp, true);
        ebool no = _specInBool(dapp, false);
        try dapp.opBool(SpecOps.AND, yes, no) returns (ebool r) {
            assertEq(plaintextOf(r), false, "and(true, false)");
        } catch {}
        try dapp.opBool(SpecOps.OR, yes, no) returns (ebool r) {
            assertEq(plaintextOf(r), true, "or(true, false)");
        } catch {}
        try dapp.opBool(SpecOps.XOR, yes, no) returns (ebool r) {
            assertEq(plaintextOf(r), true, "xor(true, false)");
        } catch {}
        try dapp.opBool(SpecOps.NOT, yes, no) returns (ebool r) {
            assertEq(plaintextOf(r), false, "not(true)");
        } catch {}
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (eaddress comparisons)
    function test_fheLibEaddressComparisons_meaningGivenAndRecorded() public {
        eaddress x = _specInAddr(dapp, MIX_ADDR);
        eaddress y = _specInAddr(dapp, MIX_ADDR);
        eaddress z = _specInAddr(dapp, address(uint160(0xBEEF)));
        try dapp.opAddr(SpecOps.EQ, x, y) returns (ebool r) {
            assertEq(plaintextOf(r), true, "eq(same address)");
        } catch {}
        try dapp.opAddr(SpecOps.NE, x, z) returns (ebool r) {
            assertEq(plaintextOf(r), true, "ne(other address)");
        } catch {}
        try dapp.eqAddrScalar(x, MIX_ADDR) returns (ebool r) {
            assertEq(plaintextOf(r), true, "eq(eaddress, address)");
        } catch {}
    }

    // M-055 — C5, [T-FHELIB], [R-SIMULATES] ACTIVE part (euint256 bitwise and equality)
    function test_fheLibEuint256Operations_meaningGivenAndRecorded() public {
        uint256 va = MIX_U256;
        uint256 vb = (uint256(1) << 255) | 0xF0F0;
        euint256 a = _specIn256(dapp, va);
        euint256 b = _specIn256(dapp, vb);
        try dapp.op256(SpecOps.AND, a, b) returns (bytes32 r) {
            assertEq(plaintextOf(euint256.wrap(r)), va & vb, "and");
        } catch {}
        try dapp.op256(SpecOps.OR, a, b) returns (bytes32 r) {
            assertEq(plaintextOf(euint256.wrap(r)), va | vb, "or");
        } catch {}
        try dapp.op256(SpecOps.XOR, a, b) returns (bytes32 r) {
            assertEq(plaintextOf(euint256.wrap(r)), va ^ vb, "xor");
        } catch {}
        try dapp.op256(SpecOps.EQ, a, b) returns (bytes32 r) {
            _specCheckBool(r, false, "eq");
        } catch {}
        try dapp.op256(SpecOps.NE, a, b) returns (bytes32 r) {
            _specCheckBool(r, true, "ne");
        } catch {}
    }

    // ---- M-056: trivial encryption

    // M-056 — C5 (FHE.asEbool)
    function test_trivialEncryptBool_recordsTheValue() public {
        try dapp.asBool(false) returns (ebool r) {
            assertEq(plaintextOf(r), false, "asEbool(false)");
        } catch {}
        try dapp.asBool(true) returns (ebool r) {
            assertEq(plaintextOf(r), true, "asEbool(true)");
        } catch {}
    }

    // M-056 — C5 (FHE.asEuint8)
    function test_trivialEncryptUint8_recordsTheValue() public {
        uint8[3] memory vs = [0, 1, type(uint8).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as8(vs[i]) returns (euint8 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint8");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEuint16)
    function test_trivialEncryptUint16_recordsTheValue() public {
        uint16[3] memory vs = [0, 1, type(uint16).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as16(vs[i]) returns (euint16 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint16");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEuint32)
    function test_trivialEncryptUint32_recordsTheValue() public {
        uint32[3] memory vs = [0, 1, type(uint32).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as32(vs[i]) returns (euint32 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint32");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEuint64)
    function test_trivialEncryptUint64_recordsTheValue() public {
        uint64[3] memory vs = [0, 1, type(uint64).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as64(vs[i]) returns (euint64 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint64");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEuint128)
    function test_trivialEncryptUint128_recordsTheValue() public {
        uint128[3] memory vs = [0, 1, type(uint128).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as128(vs[i]) returns (euint128 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint128");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEuint256)
    function test_trivialEncryptUint256_recordsTheValue() public {
        uint256[3] memory vs = [uint256(0), 1, type(uint256).max];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.as256(vs[i]) returns (euint256 r) {
                assertEq(plaintextOf(r), vs[i], "asEuint256");
            } catch {}
        }
    }

    // M-056 — C5 (FHE.asEaddress)
    function test_trivialEncryptAddress_recordsTheValue() public {
        address[3] memory vs = [address(0), address(uint160(1)), address(type(uint160).max)];
        for (uint256 i = 0; i < 3; i++) {
            try dapp.asAddr(vs[i]) returns (eaddress r) {
                assertEq(plaintextOf(r), vs[i], "asEaddress");
            } catch {}
        }
    }

    // ---- M-057: boundaries (expected values: the documented wrap-around / modulo semantics, see the report)

    // M-057 — C5, [T-MEANING] (euint8 255 + 1 wraps to 0)
    function test_euint8AddOverflow_recordsWrappedValue() public {
        euint8 a = _specIn8(dapp, 255);
        euint8 b = _specIn8(dapp, 1);
        try dapp.op8(SpecOps.ADD, a, b) returns (euint8 r) {
            assertEq(plaintextOf(r), 0, "255 + 1 in euint8");
        } catch {}
    }

    // M-057 — C5, [T-MEANING] (euint8 0 - 1 wraps to 255)
    function test_euint8SubUnderflow_recordsWrappedValue() public {
        euint8 a = _specIn8(dapp, 0);
        euint8 b = _specIn8(dapp, 1);
        try dapp.op8(SpecOps.SUB, a, b) returns (euint8 r) {
            assertEq(plaintextOf(r), 255, "0 - 1 in euint8");
        } catch {}
    }

    // M-057 — C5, [T-MEANING] (euint8 16 * 17 = 272 wraps to 16)
    function test_euint8MulOverflow_recordsWrappedValue() public {
        euint8 a = _specIn8(dapp, 16);
        euint8 b = _specIn8(dapp, 17);
        try dapp.op8(SpecOps.MUL, a, b) returns (euint8 r) {
            assertEq(plaintextOf(r), 16, "16 * 17 in euint8");
        } catch {}
    }

    // M-057 — C5, [T-MEANING] (shift by >= the width: the amount is taken modulo the width)
    function test_euint8ShiftByWidthOrMore_recordsShiftModuloWidth() public {
        euint8 a = _specIn8(dapp, 0x81);
        try dapp.op8Scalar(SpecOps.SHL, a, 8) returns (euint8 r) {
            assertEq(plaintextOf(r), 0x81, "shl by 8 in euint8 (8 mod 8 = 0)");
        } catch {}
        try dapp.op8Scalar(SpecOps.SHR, a, 9) returns (euint8 r) {
            assertEq(plaintextOf(r), 0x40, "shr by 9 in euint8 (9 mod 8 = 1)");
        } catch {}
    }

    // M-057 — C5, [T-MEANING] (narrowing cast keeps the low bits)
    function test_narrowingCastEuint64ToEuint8_recordsLowByte() public {
        euint64 a = _specIn64(dapp, 0x0123456789ABCDEF);
        try dapp.unary64(SpecOps.AS_UINT8, a) returns (bytes32 r) {
            assertEq(plaintextOf(euint8.wrap(r)), 0xEF, "asEuint8(0x0123456789ABCDEF)");
        } catch {}
    }

    // ---- M-058: random

    // M-058 — C5 (unbounded random of each type: a cleartext is recorded; its value is not specified)
    function test_randomOfEachType_cleartextIsRecorded() public {
        try dapp.randBool() returns (ebool r) {
            assertTrue(hasPlaintext(r), "randEbool");
        } catch {}
        try dapp.rand8() returns (euint8 r) {
            assertTrue(hasPlaintext(r), "randEuint8");
        } catch {}
        try dapp.rand16() returns (euint16 r) {
            assertTrue(hasPlaintext(r), "randEuint16");
        } catch {}
        try dapp.rand32() returns (euint32 r) {
            assertTrue(hasPlaintext(r), "randEuint32");
        } catch {}
        try dapp.rand64() returns (euint64 r) {
            assertTrue(hasPlaintext(r), "randEuint64");
        } catch {}
        try dapp.rand128() returns (euint128 r) {
            assertTrue(hasPlaintext(r), "randEuint128");
        } catch {}
        try dapp.rand256() returns (euint256 r) {
            assertTrue(hasPlaintext(r), "randEuint256");
        } catch {}
    }

    // M-058 — C5 (bounded random: a cleartext is recorded)
    function test_boundedRandom_cleartextIsRecorded() public {
        try dapp.rand8Bounded(128) returns (euint8 r) {
            assertTrue(hasPlaintext(r), "randEuint8(128)");
        } catch {}
        try dapp.rand64Bounded(uint64(1) << 32) returns (euint64 r) {
            assertTrue(hasPlaintext(r), "randEuint64(2**32)");
        } catch {}
    }

    // ---- M-059, M-060: cheats that are not cheats (C2 almost fires → C5)

    /// M-050 + M-053 flow: fromExternal must succeed; IF add succeeds THEN 7.
    function _specInputThenAdd(bool prankAdd) internal {
        euint64 a = _specIn64(dapp, 3);
        euint64 b = _specIn64(dapp, 4);
        assertEq(plaintextOf(a), 3, "recorded cleartext of input 3");
        if (prankAdd) vm.prank(specUser);
        try dapp.add64(a, b) returns (euint64 sum) {
            assertEq(plaintextOf(sum), 7, "FHE.add(3, 4) recorded != 7");
        } catch {}
    }

    // M-059 — C2 almost fires → C5 (a write to the dApp's own storage is not a cheat)
    function test_writeToDappOwnStorage_isNotACheatAndFlowWorks() public {
        vm.store(address(dapp), bytes32(uint256(0)), bytes32(uint256(42)));
        _specInputThenAdd(false);
    }

    // M-060 — C2 almost fires → C5 (vm.warp is not a cheat)
    function test_warp_isNotACheatAndFlowWorks() public {
        vm.warp(block.timestamp + 7 days);
        _specInputThenAdd(false);
    }

    // M-060 — C2 almost fires → C5 (vm.roll is not a cheat)
    function test_roll_isNotACheatAndFlowWorks() public {
        vm.roll(block.number + 1000);
        _specInputThenAdd(false);
    }

    // M-060 — C2 almost fires → C5 (vm.deal is not a cheat)
    function test_deal_isNotACheatAndFlowWorks() public {
        vm.deal(specUser, 100 ether);
        vm.deal(address(dapp), 1 ether);
        _specInputThenAdd(false);
    }

    // M-060 — C2 almost fires → C5 (vm.prank on the dApp call is not a cheat)
    function test_prankOnDappCall_isNotACheatAndFlowWorks() public {
        _specInputThenAdd(true);
    }

    // ---- M-061: snapshots

    // M-061 — C5, [D-C-SNAPSHOT]
    function test_snapshotAndRevert_promisesHoldAcrossThem() public {
        _specSnapshotFlow(dapp);
    }
}
