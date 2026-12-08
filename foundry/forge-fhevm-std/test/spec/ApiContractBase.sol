// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// Shared helpers of the API contract tests ([C-11]: statements of API spec, apart from the spec's promises).
abstract contract ApiContractBase is TestFhevm {
    address internal user;

    function setUp() public virtual override {
        super.setUp();
        user = makeAddr("apiContractUser");
    }

    // ----- dApp -----

    /// A dApp that names the current stack (`fhevm.protocol()`).
    function _deployDapp() internal returns (ApiContractDapp) {
        FhevmProtocolConfig memory p = fhevm.protocol();
        return new ApiContractDapp(p.acl, p.executor, p.kmsVerifier);
    }

    /// The dApp stores `FHE.fromExternal(encryptUint64(value, dApp, user))`; returns the stored handle.
    /// Order per API spec §2: the SDK call first, then the prank, then the dApp call.
    function _storeX(ApiContractDapp dapp, uint64 value) internal returns (euint64) {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(value, address(dapp), user);
        vm.prank(user);
        dapp.storeX(enc, proof);
        return dapp.x();
    }

    /// A handle the stack computed: `FHE.add` of two verified inputs.
    function _computeSum(ApiContractDapp dapp, uint64 a, uint64 b) internal returns (euint64) {
        _storeX(dapp, a);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(b, address(dapp), user);
        vm.prank(user);
        dapp.addToX(enc, proof);
        return dapp.sum();
    }

    // ----- handles no stack computed -----

    /// A well-formed handle the stack never computed: `real` with one bit of byte 0 (the hash part) flipped.
    /// Bytes 21 (kind), 22..29 (chain id), 30 (type) and 31 are those of `real`.
    function _neverComputed(euint64 real) internal pure returns (euint64) {
        return euint64.wrap(euint64.unwrap(real) ^ bytes32(uint256(1) << 255));
    }

    /// `real` with its chain-id bytes naming another chain (lowest bit of the chain id flipped).
    /// The position of the chain id (bytes 22..29) is derived from API spec §6 (byte 21 = kind, byte 30 = type)
    /// and §4.4 (`ChainIdMismatch(..., uint64 actual)`); the precondition fails when the layout is another.
    function _otherChain(euint64 real) internal view returns (euint64) {
        bytes32 raw = euint64.unwrap(real);
        assertEq(
            (uint256(raw) >> 16) & type(uint64).max, block.chainid, "precondition: bytes 22..29 hold block.chainid"
        );
        return euint64.wrap(raw ^ bytes32(uint256(1) << 16));
    }

    // ----- reverts of internal SDK functions, through an external self-call -----

    function _callSelf(bytes memory callData) internal returns (bool ok, bytes memory data) {
        (ok, data) = address(this).call(callData);
    }

    /// "Reverts": the call does not return.
    function _assertReverts(bytes memory callData, string memory what) internal {
        (bool ok,) = _callSelf(callData);
        assertFalse(ok, what);
    }

    /// "Refused": a revert with non-empty error data.
    function _assertRefused(bytes memory callData, string memory what) internal {
        (bool ok, bytes memory data) = _callSelf(callData);
        assertFalse(ok, what);
        assertGt(data.length, 0, string.concat(what, ": empty error data"));
    }

    // ----- forks -----

    /// The `cleartextChain("arbitrum")` entry (R_empty) and the block to fork, or `enabled` = false after
    /// `vm.skip` when the run has no RPC URL for `arbitrum` (`ARBITRUM_RPC_URL`) or `FHEVM_SKIP_RPC_TESTS` is set.
    function _arbitrumFork() internal returns (bool enabled, FhevmChain memory chain, uint256 blockNumber) {
        if (!ForkBlocks.enabled("arbitrum")) {
            vm.skip(true, "no RPC URL for arbitrum (ARBITRUM_RPC_URL), or FHEVM_SKIP_RPC_TESTS is set");
            return (false, chain, 0);
        }
        chain = ForkBlocks.withPrivateRpc(cleartextChain("arbitrum"), "arbitrum");
        blockNumber = ForkBlocks.pinnedOrRecent(chain.rpcUrl, "ARBITRUM_FORK_BLOCK");
        enabled = true;
    }
}
