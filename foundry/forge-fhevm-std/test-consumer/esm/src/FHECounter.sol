// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// Only the sender of the last change can decrypt `_count`.
contract FHECounter is ZamaEthereumConfig {
    euint32 internal _count;

    function getCount() external view returns (euint32) {
        return _count;
    }

    function increment(externalEuint32 encryptedAmount, bytes calldata inputProof) external {
        euint32 amount = FHE.fromExternal(encryptedAmount, inputProof);
        _count = FHE.add(_count, amount);
        _allowCount();
    }

    /// No underflow check: `_count` wraps around.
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
