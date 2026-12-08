// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FhevmVm} from "../../pkg/src/_private/FhevmVm.sol";

/// The smallest test contract a user can write: it inherits `TestFhevm` and adds nothing.
contract SmallestFhevmTest is TestFhevm {}

/**
 * The claims of docs/troubleshooting.md, "The build fails with `There are more than 256 warnings`", that a test can
 * check. The other claims are about the build: Forge's default `ignored_error_codes`, solc's limit of 256 and
 * warning 4591. This package's own full build, with `deny = "warnings"` in `foundry.toml`, checks those.
 */
contract TestContractSizeTest is Test {
    /// EIP-3860 limit on initcode, the limit of solc warning 3860.
    uint256 internal constant INITCODE_LIMIT = 49_152;
    /// EIP-170 limit on code, the limit of solc warning 5574.
    uint256 internal constant CODE_LIMIT = 24_576;

    /// "Every test contract that inherits `TestFhevm` [...] is too large for a real chain: once for its initcode".
    function test_everyTestContractExceedsTheInitcodeLimit() public pure {
        assertGt(type(SmallestFhevmTest).creationCode.length, INITCODE_LIMIT);
    }

    /// "the runtime of the library, about 440 KB" (the page names the package).
    function test_theRuntimeOfTheLibraryIsAbout440Kb() public pure {
        uint256 size = type(FhevmVm).runtimeCode.length;
        assertGt(size, 400_000, "much smaller than the documented 440 KB");
        assertLt(size, 480_000, "much larger than the documented 440 KB");
    }

    /// "carries the runtime" of the library: the initcode of the smallest test contract holds all of it.
    function test_theSmallestTestContractCarriesTheRuntime() public pure {
        assertGt(type(SmallestFhevmTest).creationCode.length, type(FhevmVm).runtimeCode.length);
    }

    /// "once more for its code (warning 5574) when the test itself is large": the smallest one stays under the limit.
    function test_theCodeOfTheSmallestTestContractIsUnderTheCodeLimit() public pure {
        assertLt(type(SmallestFhevmTest).runtimeCode.length, CODE_LIMIT);
    }
}
