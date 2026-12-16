---
title: First contract
description: Write FHECounter, a counter whose value stays encrypted on-chain.
---

# Write the first contract

A plain counter stores `_count` as a `uint32` that anyone can read on-chain. `FHECounter` stores it encrypted.

## Plain vs encrypted counter

```solidity
contract Counter {
    uint32 internal _count;

    function increment(uint32 amount) external {
        _count += amount;
    }
}
```

```solidity
contract FHECounter is ZamaEthereumConfig {
    euint32 internal _count;

    function increment(externalEuint32 encryptedAmount, bytes calldata inputProof) external {
        _count = FHE.add(_count, FHE.fromExternal(encryptedAmount, inputProof));
        FHE.allowThis(_count);
        FHE.allow(_count, msg.sender);
    }
}
```

- **`euint32`** holds a handle: a 32-byte reference to the encrypted value, never the value.
- **`externalEuint32` and `inputProof`**: the caller encrypts the amount off-chain. The proof shows it was encrypted
  for this contract.
- **`FHE.fromExternal`** checks the proof. **`FHE.add`** adds two encrypted values; the sum stays encrypted.
- **`FHE.allowThis` and `FHE.allow`**: a new encrypted value starts with no permission. The contract allows itself to
  compute on `_count` later, and allows the sender to decrypt it.
- **`ZamaEthereumConfig`** points the `FHE` library at the FHEVM contracts of Ethereum, Sepolia, and the local chain
  `31337` where tests run. For other chains, pick another configuration from `@fhevm/solidity/config/ZamaConfig.sol`:
  `ZamaPolygonConfig` (Polygon, Amoy), `ZamaBscConfig` (BNB Chain testnet, recent `@fhevm/solidity` versions only), or
  `ZamaMultiChainConfig` (every supported chain).

## The contract

Write `src/FHECounter.sol`:

<!-- source: test-consumer/esm/src/FHECounter.sol -->

```solidity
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
```

`_count` is `internal`, not `private`, so that [Public decryption](public-decryption.md) can inherit `FHECounter`
and read `_count`. Build the contract:

```sh
forge build
```

## Learn more

- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles)
- [Encrypted inputs](https://docs.zama.org/protocol/solidity-guides/smart-contract/inputs)
- [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl): what `FHE.allowThis` and `FHE.allow` grant.

## Next

[First test](first-test.md): encrypt an amount, call `FHECounter`, and decrypt the count.
