// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

/**
 * @notice TEST BUILD ONLY: the copy of `pkg/src/_private/LibForkPath.sol` that the repository's `remappings.txt`
 *         puts in its place, in every build of this repository. The published package never contains it.
 *
 * @dev WHY. A chain on a newer protocol is the one case the engine meets only when a chain upgrades first. To prove
 *      the newer-stack path today, the suite forces it on every fork of a stack this release supports: the whole
 *      suite then runs as it would on a newer stack (wrap, library signers, fork-time self-check). `forge-test.sh`
 *      runs every test entry point twice: once as the engine decides, once with `FHEVM_TEST_FORCE_NEWER_PATH=true`.
 *
 * @dev A TEST'S OWN SETTING WINS over the environment, and lives in the engine's storage (`address(this)` is the
 *      engine when it calls `forceNewerStackPath`), so it survives fork switches and does not race the suites
 *      forge runs in parallel, as `vm.setEnv` would. `pin(fhevmVm, ENGINE)` is how a test about the engine's own
 *      decision states that it runs only as the engine decides; `pin(fhevmVm, NEWER)` forces the rehearsal.
 */
library LibForkPath {
    Vm private constant VM = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    /// @notice The environment variable of the rehearsal run.
    string internal constant ENV = "FHEVM_TEST_FORCE_NEWER_PATH";

    /// @notice A test's setting: as the engine decides, whatever the environment.
    uint8 internal constant ENGINE = 1;
    /// @notice A test's setting: the newer-stack path on every fork, whatever the environment.
    uint8 internal constant NEWER = 2;

    /// @dev keccak256("fhevm.test.fork-path"): a slot of its own in the engine's storage.
    bytes32 private constant SLOT = 0x5f014c02cced70036da525da0e5bff7d64de30c6c3493b7c94a2558e2294677d;

    /// @notice Whether a fork of a supported stack takes the newer-stack path: the test's setting, else the
    ///         environment.
    function forceNewerStackPath() internal view returns (bool) {
        uint256 setting = uint256(VM.load(address(this), SLOT));
        if (setting == NEWER) return true;
        if (setting == ENGINE) return false;
        return VM.envOr(ENV, false);
    }

    /// @notice Pins the way for the rest of the test: `ENGINE` or `NEWER`. Read at each fork's preparation.
    function pin(address fhevmVm, uint8 setting) internal {
        require(setting == ENGINE || setting == NEWER, "LibForkPath: ENGINE or NEWER");
        VM.store(fhevmVm, SLOT, bytes32(uint256(setting)));
    }

    /// @notice Whether this run rehearses the newer-stack path (the environment, before any test's setting).
    function rehearsalRun() internal view returns (bool) {
        return VM.envOr(ENV, false);
    }
}
