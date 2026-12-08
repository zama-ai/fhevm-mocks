// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

/**
 * @notice Whether a fork of a SUPPORTED stack takes the newer-stack path anyway.
 *
 * @dev THE ENGINE DECIDES ALONE (owner, 2026-12-08). A fork of a stack this release supports is swapped; a fork of a
 *      newer stack takes the newer-stack path (`FhevmVm._prepareFutureStack`). No user can change that: there is
 *      no setter and no environment variable, and the answer here is always no.
 *
 * @dev TEST BUILD ONLY. The repository's `remappings.txt` (forge-fhevm-std, outside the published `pkg/`) replaces
 *      this file with `test/support/forkPath/LibForkPath.sol`, which can force the newer-stack path on every fork,
 *      so the suite rehearses it without waiting for a chain to run a newer protocol. The published package holds
 *      this file only.
 */
library LibForkPath {
    /// @notice Always false in the published engine.
    function forceNewerStackPath() internal pure returns (bool) {
        return false;
    }
}
