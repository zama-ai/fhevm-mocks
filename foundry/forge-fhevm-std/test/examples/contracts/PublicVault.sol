// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {
    FHE,
    euint8,
    euint32,
    eaddress,
    externalEuint8,
    externalEuint32,
    externalEaddress
} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Stores values that anyone may decrypt, one that only the vault may read, and checks a public
///         decryption the way a dApp does, with `FHE.checkSignatures`.
contract PublicVault is ZamaEthereumConfig {
    euint8 public eUint8;
    euint32 public eUint32;
    eaddress public eAddress;
    euint32 public secret;

    function store(externalEuint8 a, externalEuint32 b, externalEaddress c, bytes calldata inputProof) external {
        eUint8 = FHE.fromExternal(a, inputProof);
        eUint32 = FHE.fromExternal(b, inputProof);
        eAddress = FHE.fromExternal(c, inputProof);
        FHE.allowThis(eUint8);
        FHE.allowThis(eUint32);
        FHE.allowThis(eAddress);
        FHE.makePubliclyDecryptable(eUint8);
        FHE.makePubliclyDecryptable(eUint32);
        FHE.makePubliclyDecryptable(eAddress);
    }

    /// @notice Stores a value that no one may decrypt publicly: no `makePubliclyDecryptable`.
    function storeSecret(externalEuint32 s, bytes calldata inputProof) external {
        secret = FHE.fromExternal(s, inputProof);
        FHE.allowThis(secret);
    }

    /// @notice Reverts unless `decryptionProof` signs `cleartexts` as the values of `handles`.
    function verify(bytes32[] calldata handles, bytes calldata cleartexts, bytes calldata decryptionProof) external {
        FHE.checkSignatures(handles, cleartexts, decryptionProof);
    }
}
