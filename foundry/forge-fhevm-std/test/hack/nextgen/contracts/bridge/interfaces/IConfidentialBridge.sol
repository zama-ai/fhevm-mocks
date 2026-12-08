// SPDX-License-Identifier: BSD-3-Clause-Clear
// COPIED VERBATIM from zama-ai/fhevm main @ 82b5925e3 (2026-12-07), host-contracts/contracts/bridge/interfaces/IConfidentialBridge.sol
// Test fixture only (test/hack): the next-generation input path that calls the swapped InputVerifier. Do not edit.
pragma solidity ^0.8.24;

/**
 * @title   IConfidentialBridge
 */
interface IConfidentialBridge {
    /**
     * @notice Re-points the bridge's LayerZero endpoint delegate to the current ACL owner.
     * @dev    Must be restricted to the ACL contract.
     */
    function syncDelegate() external;
}
