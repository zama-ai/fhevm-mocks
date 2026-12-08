// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint32, externalEuint32} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice A dApp whose permissions the examples of the `IACL` view functions read: it stores a value, grants
///         permissions on it, discloses it, and delegates its user decryption.
contract AclVault is ZamaEthereumConfig {
    euint32 public value;

    /// Stores `v`, with a permission for this contract and a persistent one for `owner`.
    function store(externalEuint32 v, bytes calldata proof, address owner) external {
        value = FHE.fromExternal(v, proof);
        FHE.allowThis(value);
        FHE.allow(value, owner);
    }

    /// Grants `account` a permission that ends with the transaction.
    function allowForThisTransaction(address account) external {
        FHE.allowTransient(value, account);
    }

    /// Makes the value publicly decryptable.
    function disclose() external {
        FHE.makePubliclyDecryptable(value);
    }

    /// Delegates the user decryption of the values of `contractAddress` to `delegate_`, until `expirationDate`.
    function delegate(address delegate_, address contractAddress, uint64 expirationDate) external {
        FHE.delegateUserDecryption(delegate_, contractAddress, expirationDate);
    }
}
