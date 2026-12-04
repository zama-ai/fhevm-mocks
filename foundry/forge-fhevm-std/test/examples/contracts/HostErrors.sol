// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint32, euint64, externalEuint8, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice One entry point per public host error, each reached through the FHE library.
contract HostErrors is ZamaEthereumConfig {
    euint32 public stored;

    function store(externalEuint32 v, bytes calldata proof) external {
        stored = FHE.fromExternal(v, proof);
        FHE.allowThis(stored);
    }

    function divByZero() external returns (euint32) {
        return FHE.div(FHE.asEuint32(5), 0);
    }

    function randNotPowerOfTwo() external returns (euint8) {
        return FHE.randEuint8(3);
    }

    function fromExternalWrongType(externalEuint8 v, bytes calldata proof) external returns (euint8) {
        return FHE.fromExternal(v, proof);
    }

    function addStoredOf(HostErrors other) external returns (euint32) {
        return FHE.add(other.stored(), 1);
    }

    function allowStoredOf(HostErrors other, address to) external {
        FHE.allow(other.stored(), to);
    }

    function wide(uint256 n) external {
        for (uint256 i = 0; i < n; i++) {
            FHE.mul(FHE.asEuint64(uint64(i + 1)), FHE.asEuint64(uint64(i + 2)));
        }
    }

    function deep(uint256 n) external {
        euint64 x = FHE.asEuint64(1);
        for (uint256 i = 0; i < n; i++) {
            x = FHE.mul(x, x);
        }
    }

    function delegate(address delegate_, address contractAddress, uint64 expirationDate) external {
        FHE.delegateUserDecryption(delegate_, contractAddress, expirationDate);
    }

    function revoke(address delegate_, address contractAddress) external {
        FHE.revokeUserDecryptionDelegation(delegate_, contractAddress);
    }
}
