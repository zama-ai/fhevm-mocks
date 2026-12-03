// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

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

import {TestFhevm, EncryptedInput, TypedValue} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The examples of the `toE*` and `toExternalE*` conversions: quoted from their regions. Each test starts
///         from raw `bytes32` handles, as a test reads them from storage, from an event or from a trace.
contract ConvertHandlesExample is TestFhevm {
    EncryptedValues internal values;
    address internal alice;

    function setUp() public override {
        super.setUp();
        values = new EncryptedValues();
        alice = makeAddr("alice");
        values.store(alice);
    }

    // [!region toEncrypted]
    function test_convertRawHandlesToEncryptedTypes() public {
        // Raw handles: values that the contract computed.
        bytes32 rawBool = ebool.unwrap(values.eBool());
        bytes32 raw8 = euint8.unwrap(values.eUint8());
        bytes32 raw16 = euint16.unwrap(values.eUint16());
        bytes32 raw32 = euint32.unwrap(values.eUint32());
        bytes32 raw64 = euint64.unwrap(values.eUint64());
        bytes32 raw128 = euint128.unwrap(values.eUint128());
        bytes32 raw256 = euint256.unwrap(values.eUint256());
        bytes32 rawAddress = eaddress.unwrap(values.eAddress());

        // Each conversion checks that the handle holds a value of its type.
        assertTrue(plaintextOf(toEbool(rawBool)));
        assertEq(plaintextOf(toEuint8(raw8)), 8);
        assertEq(plaintextOf(toEuint16(raw16)), 16);
        assertEq(plaintextOf(toEuint32(raw32)), 32);
        assertEq(plaintextOf(toEuint64(raw64)), 64);
        assertEq(plaintextOf(toEuint128(raw128)), 128);
        assertEq(plaintextOf(toEuint256(raw256)), 256);
        assertEq(plaintextOf(toEaddress(rawAddress)), alice);
    }

    // [!endregion toEncrypted]

    // [!region wrongType]
    function test_aConversionToAnotherTypeReverts() public {
        bytes32 raw32 = euint32.unwrap(values.eUint32());

        // An `euint32` handle is not an `euint64`. Call the conversion through `this`, so that the revert is the
        // revert of a call.
        vm.expectRevert();
        this.toEuint64Externally(raw32);
    }

    function toEuint64Externally(bytes32 handle) external view returns (euint64) {
        return toEuint64(handle);
    }

    // [!endregion wrongType]

    // [!region toExternal]
    function test_convertRawInputHandlesToExternalTypes() public {
        TypedValue[] memory typed = new TypedValue[](8);
        typed[0] = tvBool(true);
        typed[1] = tvUint8(8);
        typed[2] = tvUint16(16);
        typed[3] = tvUint32(32);
        typed[4] = tvUint64(64);
        typed[5] = tvUint128(128);
        typed[6] = tvUint256(256);
        typed[7] = tvAddress(alice);
        EncryptedInput memory input = encryptValues(typed, address(values), alice);

        // Raw input handles: the handles of an encrypted input, as `bytes32`.
        bytes32 rawBool = externalEbool.unwrap(input.externalEboolAt(0));
        bytes32 raw8 = externalEuint8.unwrap(input.externalEuint8At(1));
        bytes32 raw16 = externalEuint16.unwrap(input.externalEuint16At(2));
        bytes32 raw32 = externalEuint32.unwrap(input.externalEuint32At(3));
        bytes32 raw64 = externalEuint64.unwrap(input.externalEuint64At(4));
        bytes32 raw128 = externalEuint128.unwrap(input.externalEuint128At(5));
        bytes32 raw256 = externalEuint256.unwrap(input.externalEuint256At(6));
        bytes32 rawAddress = externalEaddress.unwrap(input.externalEaddressAt(7));

        // Each conversion checks that the handle is an input handle of its type, and returns the same handle, typed.
        assertEq(externalEbool.unwrap(toExternalEbool(rawBool)), rawBool);
        assertEq(externalEuint8.unwrap(toExternalEuint8(raw8)), raw8);
        assertEq(externalEuint16.unwrap(toExternalEuint16(raw16)), raw16);
        assertEq(externalEuint32.unwrap(toExternalEuint32(raw32)), raw32);
        assertEq(externalEuint64.unwrap(toExternalEuint64(raw64)), raw64);
        assertEq(externalEuint128.unwrap(toExternalEuint128(raw128)), raw128);
        assertEq(externalEuint256.unwrap(toExternalEuint256(raw256)), raw256);
        assertEq(externalEaddress.unwrap(toExternalEaddress(rawAddress)), rawAddress);
    }

    // [!endregion toExternal]
}
