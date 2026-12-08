// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
import {LibFhevmFail} from "../../../pkg/src/_private/LibFhevmFail.sol";
import {LibFhevmCanonicalChains} from "../../../pkg/src/_private/LibFhevmCanonicalChains.sol";
import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice THE TWO STAND-INS, EACH DECLARED AS IT IS (owner, 2026-12-08; dummy-next spec Q-N-GROUP, option (c)). The
/// canonical stand-in `lab_canonical` is the canonical chain of the test-only group `labnet` and has a
/// `KMSGeneration`; the non-canonical stand-in `lab_noncanonical` is another chain of that group and has none
/// (R-TOPO-CANONICAL-ONLY). Each test applies to one of them and skips on the other; the suite runs once per
/// stand-in, under `FOUNDRY_PROFILE=labnet`. A declaration that contradicts the chain is refused by the library.
/// NOT written blind.
contract DummyNextTopologyTest is DummyNextBase {
    // -- The canonical stand-in ----------------------------------------------------------------------------------

    /// @dev Declared canonical, with its `KMSGeneration`: the library prepares the fork, and the address holds code.
    function test_theCanonicalStandInIsAcceptedWithItsKmsGeneration() public {
        if (!_beginOn(true)) return;
        assertEq(entry.chainId, LibFhevmCanonicalChains.canonicalChainIdOf(entry.fhevmGroup), "not the canonical chain");
        assertNotEq(entry.kmsGeneration, address(0), "the canonical stand-in names no KMSGeneration");
        _enterWrapped(_blk("B_F"));
        assertGt(entry.kmsGeneration.code.length, 0, "the KMSGeneration of the canonical stand-in holds no code");
    }

    /// @dev The canonical stand-in declared without its `KMSGeneration`: refused by name.
    function test_theCanonicalStandInDeclaredWithoutAKmsGenerationIsRefused() public {
        if (!_beginOn(true)) return;
        StdFhevmChains.FhevmChain memory e = _entry();
        e.kmsGeneration = address(0);
        _expectRefusedAsNotCanonical(e);
    }

    // -- The non-canonical stand-in ------------------------------------------------------------------------------

    /// @dev Declared non-canonical, with no `KMSGeneration`: the library prepares the fork.
    function test_theNonCanonicalStandInIsAcceptedWithoutAKmsGeneration() public {
        if (!_beginOn(false)) return;
        uint256 canonical = LibFhevmCanonicalChains.canonicalChainIdOf(entry.fhevmGroup);
        assertNotEq(entry.chainId, canonical, "the non-canonical stand-in is the canonical chain");
        assertEq(entry.kmsGeneration, address(0), "the non-canonical stand-in names a KMSGeneration");
        _enterWrapped(_blk("B_F"));
        assertTrue(fhevm.isForked(), "not on a fork");
    }

    /// @dev The non-canonical stand-in declared with a `KMSGeneration`: refused by name. The address given holds
    /// code (the stand-in's `ProtocolConfig`), so the refusal is the canonical rule's, not the code check's.
    function test_theNonCanonicalStandInDeclaredWithAKmsGenerationIsRefused() public {
        if (!_beginOn(false)) return;
        StdFhevmChains.FhevmChain memory e = _entry();
        e.kmsGeneration = e.protocolConfig;
        _expectRefusedAsNotCanonical(e);
    }

    // -- Helpers ---------------------------------------------------------------------------------------------------

    /// @dev `_begin` on the stand-in whose declared topology is `canonicalStandIn`; skips on the other one.
    function _beginOn(bool canonicalStandIn) private returns (bool) {
        if (!_begin(_anyScenario())) return false;
        if (canonical != canonicalStandIn) {
            vm.skip(true, canonicalStandIn ? "applies to lab_canonical only" : "applies to lab_noncanonical only");
            return false;
        }
        return true;
    }

    function _expectRefusedAsNotCanonical(StdFhevmChains.FhevmChain memory e) private {
        uint256 b = _blk("B_F");
        _requireAllowedBlock(b);
        vm.expectRevert(
            bytes(
                LibFhevmFail.kmsGenerationNotCanonical(
                    e.fhevmGroup,
                    e.chainAlias,
                    e.chainId,
                    LibFhevmCanonicalChains.canonicalChainIdOf(e.fhevmGroup),
                    e.kmsGeneration
                )
            )
        );
        fhevm.createSelectFork(e, b);
    }
}
