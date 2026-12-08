// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Plaintexts} from "../../pkg/src/TestFhevm.sol";
import {
    ebool,
    euint8,
    euint16,
    euint32,
    euint64,
    euint128,
    euint256,
    eaddress
} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// API contract cases ([C-11]): `Plaintexts` and the transport keypair (API spec §5.2, §5.3). No fork.
contract ApiContractDecryptTest is ApiContractBase {
    // M-153 — API spec: §5.3 `Plaintexts` (`handles()`, `length()`, `typeNameAt`, the `…At` accessors)
    // The names of the accessors between `boolAt` and `addressAt` (`uint8At` … `uint256At`) are inferred
    // from API spec's "`boolAt(uint256 index)` … `addressAt(uint256 index)`".
    function testPlaintextsOfAMixedPublicDecryptionReadByIndex() public {
        ApiContractDapp dapp = _deployDapp();
        dapp.makeMixedPublic(user);
        bytes32[] memory handles = _mixedHandles(dapp);

        Plaintexts memory p = decryptPublic(handles);

        assertEq(p.length(), 8, "length()");
        bytes32[] memory got = p.handles();
        assertEq(got.length, handles.length, "handles().length");
        for (uint256 i = 0; i < handles.length; i++) {
            assertEq(got[i], handles[i], "handles() keeps the inputs in order");
            p.typeNameAt(i); // returns (no revert); the value is not stated
        }

        assertEq(p.boolAt(0), true, "boolAt(0)");
        assertEq(uint256(p.uint8At(1)), uint256(dapp.MIXED_UINT8()), "uint8At(1)");
        assertEq(uint256(p.uint16At(2)), uint256(dapp.MIXED_UINT16()), "uint16At(2)");
        assertEq(uint256(p.uint32At(3)), uint256(dapp.MIXED_UINT32()), "uint32At(3)");
        assertEq(uint256(p.uint64At(4)), uint256(dapp.MIXED_UINT64()), "uint64At(4)");
        assertEq(uint256(p.uint128At(5)), uint256(dapp.MIXED_UINT128()), "uint128At(5)");
        assertEq(p.uint256At(6), dapp.MIXED_UINT256(), "uint256At(6)");
        assertEq(p.addressAt(7), user, "addressAt(7)");
    }

    // M-153 — API spec: §5.3 `Plaintexts` (`plaintext(handle)`, one per type)
    function testPlaintextsOfAMixedPublicDecryptionReadByHandle() public {
        ApiContractDapp dapp = _deployDapp();
        dapp.makeMixedPublic(user);

        Plaintexts memory p = decryptPublic(_mixedHandles(dapp));

        assertEq(p.plaintext(dapp.mixedBool()), true, "plaintext(ebool)");
        assertEq(uint256(p.plaintext(dapp.mixedUint8())), uint256(dapp.MIXED_UINT8()), "plaintext(euint8)");
        assertEq(uint256(p.plaintext(dapp.mixedUint16())), uint256(dapp.MIXED_UINT16()), "plaintext(euint16)");
        assertEq(uint256(p.plaintext(dapp.mixedUint32())), uint256(dapp.MIXED_UINT32()), "plaintext(euint32)");
        assertEq(uint256(p.plaintext(dapp.mixedUint64())), uint256(dapp.MIXED_UINT64()), "plaintext(euint64)");
        assertEq(uint256(p.plaintext(dapp.mixedUint128())), uint256(dapp.MIXED_UINT128()), "plaintext(euint128)");
        assertEq(p.plaintext(dapp.mixedUint256()), dapp.MIXED_UINT256(), "plaintext(euint256)");
        assertEq(p.plaintext(dapp.mixedAddress()), user, "plaintext(eaddress)");
    }

    // M-155 — API spec: §5.2 `generateTransportKeypair` (returns; the contents are not stated)
    function testGenerateTransportKeypairReturns() public {
        generateTransportKeypair();
    }

    function _mixedHandles(ApiContractDapp dapp) internal view returns (bytes32[] memory handles) {
        handles = new bytes32[](8);
        handles[0] = ebool.unwrap(dapp.mixedBool());
        handles[1] = euint8.unwrap(dapp.mixedUint8());
        handles[2] = euint16.unwrap(dapp.mixedUint16());
        handles[3] = euint32.unwrap(dapp.mixedUint32());
        handles[4] = euint64.unwrap(dapp.mixedUint64());
        handles[5] = euint128.unwrap(dapp.mixedUint128());
        handles[6] = euint256.unwrap(dapp.mixedUint256());
        handles[7] = eaddress.unwrap(dapp.mixedAddress());
    }
}
