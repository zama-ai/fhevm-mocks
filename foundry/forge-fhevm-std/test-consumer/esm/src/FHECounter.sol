// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// A counter whose value stays encrypted on-chain. The sender of the last change can decrypt `_count`.
contract FHECounter is ZamaEthereumConfig {
    euint32 internal _count;

    /// `_count`, encrypted: a handle that refers to the encrypted value, not the value itself.
    function getCount() external view returns (euint32) {
        return _count;
    }

    /// Adds an encrypted amount to `_count`.
    function increment(externalEuint32 encryptedAmount, bytes calldata inputProof) external {
        euint32 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _count = FHE.add(_count, amount);
        _allowCount();
    }

    /// Subtracts an encrypted amount from `_count`. There is no underflow check: `_count` wraps around.
    function decrement(externalEuint32 encryptedAmount, bytes calldata inputProof) external {
        euint32 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _count = FHE.sub(_count, amount);
        _allowCount();
    }

    function _allowCount() private {
        FHE.allowThis(_count); // this contract can compute on the new `_count` in the next call
        FHE.allow(_count, msg.sender); // the sender can decrypt the new `_count`
    }
}
