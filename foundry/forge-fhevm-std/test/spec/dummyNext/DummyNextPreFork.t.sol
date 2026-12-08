// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32} from "encrypted-types/EncryptedTypes.sol";
import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice Blind tests of row D-N-PRE-FORK of table D-N (DUMMY-NEXT-PLAN.md) at B_N, Postponed until Q-N-LIFT:
/// operations on `getEuint32Of(seedF)` (made on F) and on seedN's stored value (the `dumEuint32` result, made by a
/// next-generation call before the fork; E-N-S-NEXT): handles of unknown cleartext (T-CLEARTEXT-UNKNOWN), under the
/// pre-fork operand rule (gap 10) and R-FF-UNKNOWN (FT-FORGE-FORK-NEXT, FT-FORGE-REFUSE-BY-NAME, rank must have).
/// Scenarios: defined ones; those that call `addScalarEuint32` leave out S-N-NEW-REVERT (see CATALOG.md, G-09).
contract DummyNextPreForkTest is DummyNextBase {
    /// @dev Catalog C-P-01. D-N-PRE-FORK (POSTPONED until Q-N-LIFT): before any declaration, `hasPlaintext(h)` is
    /// false for seedF's value; `decryptPublic(h)` and an addition to it are refused with non-empty revert data
    /// (R-FF-UNKNOWN); gap 5: `getHCU(h) == 0` for a handle inherited from the chain.
    function test_postponedSeedFValueIsRefusedBeforeAnyDeclaration() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _checkUnknownRefused(_blk("B_N"), seedF);
    }

    /// @dev Catalog C-P-02. D-N-PRE-FORK (POSTPONED until Q-N-LIFT): the same for seedN's value, the result of the
    /// `dumEuint32` call made on the chain at S_N.
    function test_postponedSeedNDumResultIsRefusedBeforeAnyDeclaration() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _checkUnknownRefused(_blk("B_N"), seedN);
    }

    /// @dev Catalog C-P-03. D-N-PRE-FORK (POSTPONED until Q-N-LIFT), gap 10: after `forkUnknown(h, v)` on seedF's
    /// value, `hasPlaintext(h)` is true, `plaintextOf(h) == v`, and `addScalarEuint32(x)` gives cleartext v + x.
    function test_postponedDeclaredSeedFValueGivesTheMeaningOfTheDeclaredCleartext() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _checkDeclaredValue(seedF);
    }

    /// @dev Catalog C-P-04. D-N-PRE-FORK (POSTPONED until Q-N-LIFT), gap 10: the same on seedN's `dumEuint32` result;
    /// the later call is a library call of the S = 0.13 dApp, in the scope of R-FF-OUTCOMES (E-N-S-NEXT).
    function test_postponedDeclaredSeedNDumResultGivesTheMeaningOfTheDeclaredCleartext() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _checkDeclaredValue(seedN);
    }

    /// @dev Catalog C-P-05. D-N-PRE-FORK (POSTPONED until Q-N-LIFT), gap 10: under the type default d of euint32, a
    /// result computed from seedF's value and from seedN's value has the cleartext d + x.
    function test_postponedTypeDefaultGivesTheMeaningOfTheDefault() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _preflight(_blk("B_N"));
        _enterWrapped(_blk("B_N"));
        forkUnknownDefaultEuint32(TYPE_DEFAULT);
        _addScalarAs(seedF);
        _addScalarAs(seedN);
        euint32 rF = dApp.getEuint32Of(seedF);
        euint32 rN = dApp.getEuint32Of(seedN);
        assertEq(plaintextOf(rF), TYPE_DEFAULT + SCALAR_X, "gap 10: type default, result from seedF's value");
        assertEq(plaintextOf(rN), TYPE_DEFAULT + SCALAR_X, "gap 10: type default, result from seedN's value");
    }

    /// @dev Catalog C-P-06. D-N-PRE-FORK (POSTPONED until Q-N-LIFT), gap 10: under the deterministic policy, a result
    /// computed from seedF's value and from seedN's value is recorded (`hasPlaintext(r)`); its value is not promised.
    function test_postponedDeterministicPolicyRecordsResults() public {
        if (!_begin(_definedWithoutNewRevert())) return;
        _preflight(_blk("B_N"));
        _enterWrapped(_blk("B_N"));
        forkUnknownDeterministic();
        _addScalarAs(seedF);
        _addScalarAs(seedN);
        euint32 rF = dApp.getEuint32Of(seedF);
        euint32 rN = dApp.getEuint32Of(seedN);
        assertTrue(hasPlaintext(rF), "gap 10: deterministic policy, result from seedF's value not recorded");
        assertTrue(hasPlaintext(rN), "gap 10: deterministic policy, result from seedN's value not recorded");
    }

    /// @dev Catalog C-P-07. D-N-PRE-FORK (POSTPONED until Q-N-LIFT), R-FF-OUTCOMES item 1: an ACL call on h that
    /// reaches no wrapped proxy (`isAllowed`) keeps the outcome of the raw fork. The signature
    /// `isAllowed(bytes32,address)` is not given by the spec (CATALOG.md, G-08): the test compares the raw outcome
    /// (success flag and return data) of the same low-level call on both forks, whatever it is, and logs it.
    function test_postponedAclIsAllowedOnPreForkHandlesKeepsTheRawOutcome() public {
        if (!_begin(_definedScenarios())) return;
        uint256 bN = _blk("B_N");
        _preflight(bN);
        bytes[2] memory queries = [_isAllowedQuery(seedF), _isAllowedQuery(seedN)];
        bool[2] memory okRaw;
        bytes[2] memory retRaw;
        for (uint256 i; i < 2; ++i) {
            (okRaw[i], retRaw[i]) = entry.acl.staticcall(queries[i]);
            emit log_named_bytes("isAllowed(seed value, dApp) on the raw fork", retRaw[i]);
        }
        _enterWrapped(bN);
        for (uint256 i; i < 2; ++i) {
            (bool ok, bytes memory ret) = entry.acl.staticcall(queries[i]);
            assertEq(ok, okRaw[i], "R-FF-OUTCOMES item 1: isAllowed success differs from the raw fork");
            assertEq(ret, retRaw[i], "R-FF-OUTCOMES item 1: isAllowed result differs from the raw fork");
        }
    }

    function _isAllowedQuery(address account) internal view returns (bytes memory) {
        bytes32 h = euint32.unwrap(dApp.getEuint32Of(account));
        return abi.encodeWithSignature("isAllowed(bytes32,address)", h, address(dApp));
    }

    /// @dev `forkUnknown(h, v)` on the stored value of `account`, then `addScalarEuint32(x)` as `account`.
    function _checkDeclaredValue(address account) internal {
        uint256 bN = _blk("B_N");
        _preflight(bN);
        _enterWrapped(bN);
        euint32 h = dApp.getEuint32Of(account);
        forkUnknown(h, DECLARED);
        assertTrue(hasPlaintext(h), "gap 10: hasPlaintext(h) false after forkUnknown");
        assertEq(plaintextOf(h), DECLARED, "gap 10: plaintextOf(h) is not the declared value");
        _addScalarAs(account);
        euint32 r = dApp.getEuint32Of(account);
        assertEq(plaintextOf(r), DECLARED + SCALAR_X, "gap 10: result from h does not have the meaning from v");
    }

    function _addScalarAs(address account) internal {
        vm.prank(account);
        dApp.addScalarEuint32(SCALAR_X, false);
    }
}
