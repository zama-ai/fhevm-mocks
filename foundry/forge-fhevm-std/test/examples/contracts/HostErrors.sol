// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint8, euint32, euint64, externalEuint8, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {FheType} from "@fhevm/solidity/lib/FheType.sol";
import {IFHEVMExecutor} from "@fhevm/solidity/lib/Impl.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice One entry point per public host error: through the FHE library, a direct call to the executor, or a
///         handle wrapped as another type, the three ways a dApp reaches the host contracts.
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

    /// @notice Calls the executor directly, as a dApp that verifies an input without `FHE.fromExternal` does.
    function verifyInputDirectly(address executor, bytes32 handle, bytes calldata proof) external returns (bytes32) {
        return IFHEVMExecutor(executor).verifyInput(handle, msg.sender, proof, FheType(uint8(handle[30])));
    }

    /// @notice Adds an euint64 to an euint32 by a direct call to the executor: the FHE library would refuse the
    ///         mix of types before reaching it.
    function addMixedTypesDirectly(address executor) external returns (bytes32) {
        bytes32 a = euint32.unwrap(FHE.asEuint32(1));
        bytes32 b = euint64.unwrap(FHE.asEuint64(1));
        return IFHEVMExecutor(executor).fheAdd(a, b, bytes1(0x00));
    }
}
