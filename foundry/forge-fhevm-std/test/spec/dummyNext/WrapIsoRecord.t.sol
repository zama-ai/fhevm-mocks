// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8 step 2: the record of `_scenarioBasic` at B_F, in one mode. Checks that each field is filled as
/// the scenario implies, and logs the whole record (run with -vv to read it). The comparison of the two modes is
/// steps 3 and 4. NOT written blind.
abstract contract WrapIsoRecordTest is WrapIsoBase {
    function _mode() internal view returns (string memory) {
        return wrapMode ? "wrap" : "swap";
    }

    function test_recordOfTheBasicScenarioIsFilled() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("B_F"));
        _enterWrapped(_blk("B_F"));
        assertEq(_isWrapper(entry.fhevmExecutor), wrapMode, "the fork is not prepared in the mode asked");
        Outcome[] memory r = _scenarioBasic();
        for (uint256 i; i < r.length; ++i) {
            _logOutcome(_mode(), r[i]);
        }
        // setClearEuint32(VALUE_A)
        assertTrue(r[0].ok, "setClear: reverted");
        assertTrue(r[0].hasPlaintext, "setClear: result not recorded");
        assertEq(r[0].plaintext, VALUE_A, "setClear: cleartext");
        assertGt(r[0].hcu, 0, "setClear: no HCU reading for the result");
        assertGt(r[0].txHcu, 0, "setClear: meter at zero after the call");
        assertGt(r[0].events.length, 0, "setClear: no host or dApp event");
        assertGt(r[0].gas, 0, "setClear: no gas measured");
        // addScalarEuint32(ISO_SCALAR) on it
        assertTrue(r[1].ok, "addScalar: reverted");
        assertEq(r[1].plaintext, VALUE_A + ISO_SCALAR, "addScalar: cleartext");
        assertGt(r[1].hcu, r[0].hcu, "addScalar: depth not above its operand's");
        // addEuint32(encrypted SCALAR_X) on it
        assertTrue(r[2].ok, "addEuint32: reverted");
        assertEq(r[2].plaintext, VALUE_A + ISO_SCALAR + SCALAR_X, "addEuint32: cleartext");
        // an operation on a handle made before the fork
        assertFalse(r[3].ok, "unknown: an operation on a handle made before the fork succeeded");
        assertGt(r[3].revertData.length, 0, "unknown: refused with empty revert data");
        assertEq(r[3].result, bytes32(0), "unknown: a reverted call has a result");
    }
}

contract WrapIsoRecordWrapTest is WrapIsoRecordTest {}

contract WrapIsoRecordSwapTest is WrapIsoRecordTest {
    constructor() {
        wrapMode = false;
    }
}
