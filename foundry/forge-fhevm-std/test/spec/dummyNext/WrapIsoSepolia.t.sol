// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {WrapIsoOpsTest} from "./WrapIsoOps.t.sol";
import {WrapIsoDecryptTest} from "./WrapIsoDecrypt.t.sol";
import {WrapIsoNaryTest} from "./WrapIsoNary.t.sol";
import {WrapIsoRefusalsTest} from "./WrapIsoRefusals.t.sol";
import {WrapIsoTypesTest} from "./WrapIsoTypes.t.sol";

/// @notice FP-8 step 7: the suites that deploy their own dApp (5a to 5d, 5g), on two forks of one Sepolia `testnet`
/// block instead of the stand-in's B_F. On 2026-12-07 every host contract of the entry reads the version F vendors.
/// The suites 5e and 5f need the stand-in's handle made before the fork: they do not run here. NOT written blind.
contract WrapIsoOpsSepoliaTest is WrapIsoOpsTest {
    function _isoTarget() internal override returns (bool, uint256) {
        return _sepoliaTarget();
    }
}

contract WrapIsoDecryptSepoliaTest is WrapIsoDecryptTest {
    function _isoTarget() internal override returns (bool, uint256) {
        return _sepoliaTarget();
    }
}

contract WrapIsoNarySepoliaTest is WrapIsoNaryTest {
    function _isoTarget() internal override returns (bool, uint256) {
        return _sepoliaTarget();
    }
}

contract WrapIsoRefusalsSepoliaTest is WrapIsoRefusalsTest {
    function _isoTarget() internal override returns (bool, uint256) {
        return _sepoliaTarget();
    }
}

contract WrapIsoTypesSepoliaTest is WrapIsoTypesTest {
    function _isoTarget() internal override returns (bool, uint256) {
        return _sepoliaTarget();
    }
}
