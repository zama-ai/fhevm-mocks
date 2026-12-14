// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmChains} from "./StdFhevmChains.sol";

/// @custom:api types.FhevmHCUMeter
// `HCU` stays upper-case, as it is in every other identifier here; the lint wants `Fhevm Hcu Meter`.
// forge-lint: disable-next-line(pascal-case-struct)
struct FhevmHCUMeter {
    uint256 transaction;
    uint256 maxHandle;
}

/// @custom:api types.FhevmProtocolConfig
struct FhevmProtocolConfig {
    address acl;
    address executor;
    address kmsVerifier;
}

interface IFhevm {
    // -- Forks ----------------------------------------------------------------

    /// @custom:api fhevm.createSelectFork
    function createSelectFork(StdFhevmChains.FhevmChain calldata chain) external returns (uint256 forkId);
    /// @custom:api fhevm.createSelectFork
    function createSelectFork(StdFhevmChains.FhevmChain calldata chain, uint256 blockNumber)
        external
        returns (uint256 forkId);

    /// @custom:api fhevm.createFork
    function createFork(StdFhevmChains.FhevmChain calldata chain) external returns (uint256 forkId);
    /// @custom:api fhevm.createFork
    function createFork(StdFhevmChains.FhevmChain calldata chain, uint256 blockNumber) external returns (uint256 forkId);

    /// @custom:api fhevm.selectFork
    function selectFork(uint256 forkId) external;

    /// @custom:api fhevm.rollFork
    function rollFork(uint256 blockNumber) external;
    /// @custom:api fhevm.rollFork
    function rollFork(uint256 forkId, uint256 blockNumber) external;

    // -- Queries --------------------------------------------------------------

    /// @custom:api fhevm.activeFork
    function activeFork() external view returns (uint256 forkId);

    /// @custom:api fhevm.isForked
    function isForked() external view returns (bool);

    // -- The current stack ----------------------------------------------------

    /// @custom:api fhevm.protocol
    function protocol() external view returns (FhevmProtocolConfig memory);

    /// @custom:api fhevm.hasProtocol
    function hasProtocol() external view returns (bool);

    // -- Snapshots ------------------------------------------------------------

    /// @custom:api fhevm.snapshotState
    function snapshotState() external returns (uint256 snapshotId);

    /// @custom:api fhevm.revertToState
    function revertToState(uint256 snapshotId) external returns (bool success);

    // -- Anvil ----------------------------------------------------------------

    /// @custom:api fhevm.setAnvilMirror
    function setAnvilMirror(bool enabled) external;
    /// @custom:api fhevm.anvilMirror
    function anvilMirror() external view returns (bool);
}
