// SPDX-License-Identifier: MIT OR Apache-2.0
pragma solidity ^0.8.24;

// HAND-WRITTEN, in the style of the generated fixtures: scripts/gen-op-dapp.py only knows unary and
// binary operators. Edit this file by hand.

import {FHE, euint8, euint16, euint32, euint64, euint128, euint256, eaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FHEext} from "../utils/FHEext.sol";

// FHE.isIn for the operator vector tests: one wrapper per overload FHE.sol declares (euint8..euint128,
// eaddress as e160, euint256), each calling exactly that overload. The value and every set element
// arrive as inputs, each with the proof of the input it came from: `proofs[0]` the value's, `proofs[1 + i]`
// set element i's. One input holds at most 2048 encrypted bits, so a long set spans several. An empty set
// is a real case.
contract IsInDapp is ZamaEthereumConfig {
    function isIn_e8(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint8[] memory s = new euint8[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint8(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint8(value, proofs[0]), s));
    }

    function isIn_e16(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint16[] memory s = new euint16[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint16(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint16(value, proofs[0]), s));
    }

    function isIn_e32(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint32[] memory s = new euint32[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint32(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint32(value, proofs[0]), s));
    }

    function isIn_e64(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint64[] memory s = new euint64[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint64(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint64(value, proofs[0]), s));
    }

    function isIn_e128(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint128[] memory s = new euint128[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint128(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint128(value, proofs[0]), s));
    }

    function isIn_e160(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        eaddress[] memory s = new eaddress[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEaddress(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEaddress(value, proofs[0]), s));
    }

    function isIn_e256(bytes32 value, bytes32[] calldata set, bytes[] calldata proofs) external returns (bytes32) {
        euint256[] memory s = new euint256[](set.length);
        for (uint256 i = 0; i < set.length; i++) {
            s[i] = FHEext.fromExternalEuint256(set[i], proofs[i + 1]);
        }
        return FHEext.allowToBytes32(FHE.isIn(FHEext.fromExternalEuint256(value, proofs[0]), s));
    }
}
