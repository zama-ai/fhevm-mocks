// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// TEST CODE ONLY (owner, 2026-12-08: dummy-next spec Q-N-GROUP, option (c)). The `labnet` build profile of
// foundry.toml compiles this file IN PLACE OF pkg/src/_private/LibFhevmCanonicalChains.sol, which is generated
// from fhevm-chains.config.json and never carries a test group. It is that table, row for row, plus one row: the
// test-only group `labnet` of the dummy-next stand-ins, whose canonical chain is `lab_canonical` (900015).
// `lab_noncanonical` (900017) is a non-canonical chain of the same group. No production build ever sees this row.

/// @notice The canonical chain of each fhevm group, with the test-only group `labnet`.
library LibFhevmCanonicalChains {
    /// @notice The canonical chain id of `fhevmGroup`, or 0 for a group this table does not know.
    function canonicalChainIdOf(string memory fhevmGroup) internal pure returns (uint256) {
        // forge-lint: disable-next-line(asm-keccak256)
        bytes32 g = keccak256(bytes(fhevmGroup));
        if (g == keccak256("mainnet")) return 1;
        if (g == keccak256("testnet")) return 11155111;
        if (g == keccak256("devnet")) return 11155111;
        if (g == keccak256("labnet")) return 900015;
        return 0;
    }
}
