---
title: First contract
description: Write FHECounter, a counter whose value stays encrypted on-chain.
---

# Write the first contract

A plain counter keeps `_count` as a `uint32` that anyone can read on-chain. `FHECounter` keeps `_count` encrypted
instead.

## From a plain counter to an encrypted counter

Four changes turn a plain counter into `FHECounter`:

| Plain counter | `FHECounter` | Why |
| --- | --- | --- |
| `uint32 _count` | `euint32 _count` | `_count` is an encrypted value. On-chain, an `euint32` holds a handle: a 32-byte reference to the encrypted value, never the value. |
| `increment(uint32 amount)` | `increment(externalEuint32 encryptedAmount, bytes calldata inputProof)` | The caller encrypts the amount off-chain. The proof shows that the caller encrypted the amount for this contract. |
| `_count += amount` | `FHE.add(_count, FHE.fromExternal(encryptedAmount, inputProof))` | `FHE.fromExternal` checks the proof. `FHE.add` adds two encrypted values, and the sum stays encrypted. |
| nothing | `FHE.allowThis(_count)` and `FHE.allow(_count, msg.sender)` | Each new encrypted value starts with no permission. `FHECounter` grants itself the right to compute on `_count`, and grants the sender the right to decrypt `_count`. |

The contract also inherits `ZamaEthereumConfig`, which points the `FHE` library at the FHEVM contracts of Ethereum,
Sepolia, or the local chain `31337` where the tests run. A contract for another chain inherits the configuration of
that chain from `@fhevm/solidity/config/ZamaConfig.sol`, as `ZamaBscConfig` for the BNB Chain testnet, or
`ZamaMultiChainConfig` for every supported chain.

## The contract

Write `src/FHECounter.sol`:

<!-- source: test-consumer/esm/src/FHECounter.sol -->

```solidity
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
```

`_count` is `internal`, so that a later page can extend the contract.

Build the contract:

```sh
forge build
```

## Learn more

- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles): what an encrypted value holds.
- [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl): the permissions that
  `FHE.allow` and `FHE.allowThis` grant.

## Next

[First test](first-test.md): encrypt an amount, call `FHECounter`, and decrypt `_count`.
