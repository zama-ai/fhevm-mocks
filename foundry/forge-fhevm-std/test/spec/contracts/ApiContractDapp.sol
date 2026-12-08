// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {
    ebool,
    euint8,
    euint16,
    euint32,
    euint64,
    euint128,
    euint256,
    eaddress,
    externalEuint64
} from "encrypted-types/EncryptedTypes.sol";

/// Helper dApp of the API contract tests, compiled with the installed the fhevm/solidity package (S = 0.13).
/// It names its stack by the three addresses the test reads from `fhevm.protocol()`, so that the same dApp
/// works in memory and on a fork of a chain with no FHEVM protocol.
contract ApiContractDapp {
    uint8 public constant MIXED_UINT8 = 201;
    uint16 public constant MIXED_UINT16 = 40_001;
    uint32 public constant MIXED_UINT32 = 3_000_000_001;
    uint64 public constant MIXED_UINT64 = 10_000_000_000_000_000_001;
    uint128 public constant MIXED_UINT128 = (uint128(1) << 100) + 1;
    uint256 public constant MIXED_UINT256 = (uint256(1) << 200) + 1;

    euint64 public x;
    euint64 public sum;
    euint8 public small;

    ebool public mixedBool;
    euint8 public mixedUint8;
    euint16 public mixedUint16;
    euint32 public mixedUint32;
    euint64 public mixedUint64;
    euint128 public mixedUint128;
    euint256 public mixedUint256;
    eaddress public mixedAddress;

    constructor(address acl, address executor, address kmsVerifier) {
        FHE.setCoprocessor(
            CoprocessorConfig({ACLAddress: acl, CoprocessorAddress: executor, KMSVerifierAddress: kmsVerifier})
        );
    }

    /// x := the verified input (an input handle).
    function storeX(externalEuint64 enc, bytes calldata inputProof) external {
        x = FHE.fromExternal(enc, inputProof);
        FHE.allowThis(x);
    }

    /// sum := x + the verified input (a computed handle).
    function addToX(externalEuint64 enc, bytes calldata inputProof) external {
        sum = FHE.add(x, FHE.fromExternal(enc, inputProof));
        FHE.allowThis(sum);
    }

    /// small := 1 + 2 as an euint8 (a computed handle of another type than euint64).
    function computeSmall() external {
        small = FHE.add(FHE.asEuint8(1), FHE.asEuint8(2));
        FHE.allowThis(small);
    }

    /// One publicly decryptable value of each encrypted type.
    function makeMixedPublic(address a) external {
        mixedBool = FHE.asEbool(true);
        FHE.allowThis(mixedBool);
        FHE.makePubliclyDecryptable(mixedBool);

        mixedUint8 = FHE.asEuint8(MIXED_UINT8);
        FHE.allowThis(mixedUint8);
        FHE.makePubliclyDecryptable(mixedUint8);

        mixedUint16 = FHE.asEuint16(MIXED_UINT16);
        FHE.allowThis(mixedUint16);
        FHE.makePubliclyDecryptable(mixedUint16);

        mixedUint32 = FHE.asEuint32(MIXED_UINT32);
        FHE.allowThis(mixedUint32);
        FHE.makePubliclyDecryptable(mixedUint32);

        mixedUint64 = FHE.asEuint64(MIXED_UINT64);
        FHE.allowThis(mixedUint64);
        FHE.makePubliclyDecryptable(mixedUint64);

        mixedUint128 = FHE.asEuint128(MIXED_UINT128);
        FHE.allowThis(mixedUint128);
        FHE.makePubliclyDecryptable(mixedUint128);

        mixedUint256 = FHE.asEuint256(MIXED_UINT256);
        FHE.allowThis(mixedUint256);
        FHE.makePubliclyDecryptable(mixedUint256);

        mixedAddress = FHE.asEaddress(a);
        FHE.allowThis(mixedAddress);
        FHE.makePubliclyDecryptable(mixedAddress);
    }
}
