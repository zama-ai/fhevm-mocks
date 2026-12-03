// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, euint32, euint64, euint128, euint256, eaddress} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Holds one encrypted value of each type, computed on chain. Only the contract may use the values: no
///         account may decrypt them.
contract EncryptedValues is ZamaEthereumConfig {
    ebool public eBool;
    euint8 public eUint8;
    euint16 public eUint16;
    euint32 public eUint32;
    euint64 public eUint64;
    euint128 public eUint128;
    euint256 public eUint256;
    eaddress public eAddress;

    /// @notice Stores `true`, 8, 16, 32, 64, 128, 256 and `owner`, one value per type.
    function store(address owner) external {
        eBool = FHE.asEbool(true);
        eUint8 = FHE.asEuint8(8);
        eUint16 = FHE.asEuint16(16);
        eUint32 = FHE.asEuint32(32);
        eUint64 = FHE.asEuint64(64);
        eUint128 = FHE.asEuint128(128);
        eUint256 = FHE.asEuint256(256);
        eAddress = FHE.asEaddress(owner);

        FHE.allowThis(eBool);
        FHE.allowThis(eUint8);
        FHE.allowThis(eUint16);
        FHE.allowThis(eUint32);
        FHE.allowThis(eUint64);
        FHE.allowThis(eUint128);
        FHE.allowThis(eUint256);
        FHE.allowThis(eAddress);
    }

    /// @notice Adds `amount` to `eUint32`: one FHE operation.
    function addToUint32(uint32 amount) external {
        eUint32 = FHE.add(eUint32, amount);
        FHE.allowThis(eUint32);
    }

    /// @notice Doubles `eUint64` `times` times, each addition on the result of the previous one: a chain of
    ///         `times` dependent FHE operations in one transaction.
    function doubleUint64(uint256 times) external {
        euint64 value = eUint64;
        for (uint256 i = 0; i < times; i++) {
            value = FHE.add(value, value);
        }
        eUint64 = value;
        FHE.allowThis(eUint64);
    }
}
