// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {StdFhevmVersion} from "../../../pkg/src/StdFhevmVersion.sol";

/// @notice The example of `VERSION`: quoted from its region.
contract VersionExample is TestFhevm {
    // [!region version]
    function test_readTheVersionOfTheLibrary() public {
        string memory version = StdFhevmVersion.VERSION;
        emit log_named_string("@fhevm/forge", version);

        // major.minor.patch
        assertEq(vm.split(version, ".").length, 3);
    }

    // [!endregion version]
}
