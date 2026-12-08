// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {EncryptedInput, TypedValue} from "../../pkg/src/TestFhevm.sol";
import {ApiContractBase} from "./ApiContractBase.sol";

/// API contract cases ([C-11]): batch encryption and `EncryptedInput` (API spec §4.3, §4.4). No fork.
/// Every batch mixes the types in a fixed order, so that a typed accessor returns at an index only when the
/// order is kept.
contract ApiContractEncryptTest is ApiContractBase {
    address internal dapp;

    function setUp() public override {
        super.setUp();
        dapp = address(_deployDapp());
    }

    // M-150 — API spec: §4.3 `encryptValue`, §4.4 `EncryptedInput`
    function testEncryptValueOfOneUint8GivesOneHandleForTheCurrentChain() public {
        EncryptedInput memory e = encryptValue(tvUint8(7), dapp, user);

        assertEq(e.length(), 1, "length()");
        assertEq(e.chainId(), block.chainid, "chainId()");
        // Each of these returns (no revert); the values are not stated.
        e.externalEuint8At(0);
        e.inputProof();
        e.version();
        e.typeNameAt(0);
        e.abiEncoded();
    }

    // M-151 — API spec: §4.3 `encryptValues` (1 TypedValue argument)
    function testEncryptValuesOfOneArgumentKeepsCountAndOrder() public {
        EncryptedInput memory e = encryptValues(tvBool(true), dapp, user);

        assertEq(e.length(), 1, "length()");
        e.externalEboolAt(0);
    }

    // M-151 — API spec: §4.3 `encryptValues` (2 TypedValue arguments)
    function testEncryptValuesOfTwoArgumentsKeepsCountAndOrder() public {
        EncryptedInput memory e = encryptValues(tvBool(true), tvUint8(2), dapp, user);

        assertEq(e.length(), 2, "length()");
        e.externalEboolAt(0);
        e.externalEuint8At(1);
    }

    // M-151 — API spec: §4.3 `encryptValues` (3 TypedValue arguments)
    function testEncryptValuesOfThreeArgumentsKeepsCountAndOrder() public {
        EncryptedInput memory e = encryptValues(tvBool(true), tvUint8(2), tvUint16(3), dapp, user);

        assertEq(e.length(), 3, "length()");
        e.externalEboolAt(0);
        e.externalEuint8At(1);
        e.externalEuint16At(2);
    }

    // M-151 — API spec: §4.3 `encryptValues` (4 TypedValue arguments)
    function testEncryptValuesOfFourArgumentsKeepsCountAndOrder() public {
        EncryptedInput memory e = encryptValues(tvBool(true), tvUint8(2), tvUint16(3), tvUint32(4), dapp, user);

        assertEq(e.length(), 4, "length()");
        e.externalEboolAt(0);
        e.externalEuint8At(1);
        e.externalEuint16At(2);
        e.externalEuint32At(3);
    }

    // M-151 — API spec: §4.3 `encryptValues` (5 TypedValue arguments, the ceiling)
    function testEncryptValuesOfFiveArgumentsKeepsCountAndOrder() public {
        EncryptedInput memory e =
            encryptValues(tvBool(true), tvUint8(2), tvUint16(3), tvUint32(4), tvUint64(5), dapp, user);

        assertEq(e.length(), 5, "length()");
        e.externalEboolAt(0);
        e.externalEuint8At(1);
        e.externalEuint16At(2);
        e.externalEuint32At(3);
        e.externalEuint64At(4);
    }

    // M-151 — API spec: §4.3 `encryptValues(TypedValue[])` (beyond 5 values: the array form)
    function testEncryptValuesOfAnArrayOfEightKeepsCountAndOrder() public {
        EncryptedInput memory e = encryptValues(_allTypes(), dapp, user);

        _assertAllTypesInOrder(e);
    }

    // M-151 — API spec: §4.3 `encryptValues(bytes)` (`abi.encode(typeId, value, typeId, value, ...)`)
    function testEncryptValuesOfAbiBytesKeepsCountAndOrder() public {
        TypedValue[] memory v = _allTypes();
        // Same bytes as abi.encode(t0, v0, ..., t7, v7): every field is a static word.
        bytes memory pairs;
        for (uint256 i = 0; i < v.length; i++) {
            pairs = bytes.concat(pairs, abi.encode(v[i]._t, v[i]._v));
        }

        EncryptedInput memory e = encryptValues(pairs, dapp, user);

        _assertAllTypesInOrder(e);
    }

    function _allTypes() internal view returns (TypedValue[] memory v) {
        v = new TypedValue[](8);
        v[0] = tvBool(true);
        v[1] = tvUint8(2);
        v[2] = tvUint16(3);
        v[3] = tvUint32(4);
        v[4] = tvUint64(5);
        v[5] = tvUint128(6);
        v[6] = tvUint256(7);
        v[7] = tvAddress(user);
    }

    function _assertAllTypesInOrder(EncryptedInput memory e) internal pure {
        assertEq(e.length(), 8, "length()");
        e.externalEboolAt(0);
        e.externalEuint8At(1);
        e.externalEuint16At(2);
        e.externalEuint32At(3);
        e.externalEuint64At(4);
        e.externalEuint128At(5);
        e.externalEuint256At(6);
        e.externalEaddressAt(7);
    }
}
