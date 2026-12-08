// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
import {DummyNextBase} from "./DummyNextBase.sol";

/// @notice Blind tests of the requirements on the tests of DUMMY-NEXT-PLAN.md: R-N-ZERO-DEFAULT, R-N-CONFIG,
/// R-N-NO-LEAK, R-N-ENTRY, R-N-NODE-READONLY and R-N-PREFLIGHT at every block named in public.blocks (X-N-PUBLIC).
contract DummyNextGuardsTest is DummyNextBase {
    // -----------------------------------------------------------------------------------------------------------
    // R-N-ZERO-DEFAULT, X-N-PUBLIC
    // -----------------------------------------------------------------------------------------------------------

    /// @dev Catalog C-G-01. R-N-ZERO-DEFAULT: skipped when FHEVM_DUMMY_NEXT_MANIFEST_JSON is unset or empty (the
    /// skip is the first step of `_begin`); when set, the JSON holds every field X-N-PUBLIC lists.
    function test_manifestFromEnvironmentHoldsEveryFieldOfXnPublic() public {
        if (!_begin(_anyScenario())) return;
        string[] memory keys = new string[](12);
        keys[0] = ".formatVersion";
        keys[1] = ".scenario.tag";
        keys[2] = ".scenario.properties";
        keys[3] = ".scenario.mutations";
        keys[4] = ".chainId";
        keys[5] = ".entry.chainAlias";
        keys[6] = ".owner";
        keys[7] = ".deployer";
        keys[8] = ".blocks";
        keys[9] = ".versions";
        keys[10] = ".hostSet";
        keys[11] = ".dApp.address";
        for (uint256 i; i < keys.length; ++i) {
            assertTrue(vm.keyExistsJson(manifest, keys[i]), string.concat("X-N-PUBLIC: missing key ", keys[i]));
        }
        assertTrue(vm.keyExistsJson(manifest, ".upgrade"), "X-N-PUBLIC: missing key .upgrade");
        assertTrue(vm.keyExistsJson(manifest, ".implementations"), "X-N-PUBLIC: missing key .implementations");
        assertTrue(vm.keyExistsJson(manifest, ".dApp.seedF.address"), "X-N-PUBLIC: missing key .dApp.seedF");
        assertTrue(vm.keyExistsJson(manifest, ".dApp.seedN.address"), "X-N-PUBLIC: missing key .dApp.seedN");
    }

    // -----------------------------------------------------------------------------------------------------------
    // R-N-CONFIG and the row choice of table D-N
    // -----------------------------------------------------------------------------------------------------------

    /// @dev Catalog C-G-02. R-N-CONFIG: this test names S-N-DUM only and is skipped for any other tag. For S-N-DUM
    /// the scenario is `defined` (so D-N-LISTED does not match) with the properties `adds-operator` and
    /// `partial-bump` (so D-N-PARTIAL matches at B_N), as the Scenarios table and T-N-SCENARIO say.
    function test_sNDumIsADefinedPartialBumpThatAddsAnOperator() public {
        if (!_begin(_sDumOnly())) return;
        assertEq(_str(".scenario.status"), "defined", "S-N-DUM: status is not defined");
        string[] memory properties = vm.parseJsonStringArray(manifest, ".scenario.properties.value");
        assertTrue(_contains(properties, "adds-operator"), "S-N-DUM: property adds-operator missing");
        assertTrue(_contains(properties, "partial-bump"), "S-N-DUM: property partial-bump missing");
    }

    // -----------------------------------------------------------------------------------------------------------
    // R-N-NO-LEAK, R-N-ENTRY
    // -----------------------------------------------------------------------------------------------------------

    /// @dev Catalog C-G-03. R-N-NO-LEAK: every value a test hands to forge-fhevm-std (the entry fields and the dApp
    /// address) is marked knownToF true. The other path, a fork block, is allowed knownToF false.
    function test_everyValueHandedToForgeFhevmStdIsKnownToF() public {
        if (!_begin(_anyScenario())) return;
        string[] memory paths = new string[](13);
        paths[0] = ".entry.chainAlias";
        paths[1] = ".entry.fhevmGroup";
        paths[2] = ".entry.chainId";
        paths[3] = ".entry.rpcUrl";
        paths[4] = ".entry.relayerUrl";
        paths[5] = ".entry.acl";
        paths[6] = ".entry.fhevmExecutor";
        paths[7] = ".entry.inputVerifier";
        paths[8] = ".entry.kmsVerifier";
        paths[9] = ".entry.protocolConfig";
        paths[10] = ".entry.kmsGeneration";
        paths[11] = ".entry.decryption";
        paths[12] = ".entry.inputVerification";
        for (uint256 i; i < paths.length; ++i) {
            _requireKnownToF(paths[i]);
        }
        _requireKnownToF(".dApp.address");
    }

    /// @dev Catalog C-G-04. R-N-ENTRY: after `setFhevmChain` then `getFhevmChain(group, alias)`, the entry has every
    /// field of public.entry, `kmsGeneration` included, and its chain id is public.chainId.
    function test_entryReadBackEqualsPublicEntry() public {
        if (!_begin(_anyScenario())) return;
        StdFhevmChains.FhevmChain memory e = _entry();
        assertEq(e.fhevmGroup, _str(".entry.fhevmGroup"), "R-N-ENTRY: fhevmGroup");
        assertEq(e.chainAlias, _str(".entry.chainAlias"), "R-N-ENTRY: chainAlias");
        assertEq(e.chainId, _uint(".entry.chainId"), "R-N-ENTRY: chainId");
        assertEq(e.chainId, _uint(".chainId"), "R-N-ENTRY: entry chainId differs from public.chainId");
        assertEq(e.rpcUrl, _str(".entry.rpcUrl"), "R-N-ENTRY: rpcUrl");
        assertEq(e.relayerUrl, _str(".entry.relayerUrl"), "R-N-ENTRY: relayerUrl");
        assertEq(e.acl, _addr(".entry.acl"), "R-N-ENTRY: acl");
        assertEq(e.fhevmExecutor, _addr(".entry.fhevmExecutor"), "R-N-ENTRY: fhevmExecutor");
        assertEq(e.inputVerifier, _addr(".entry.inputVerifier"), "R-N-ENTRY: inputVerifier");
        assertEq(e.kmsVerifier, _addr(".entry.kmsVerifier"), "R-N-ENTRY: kmsVerifier");
        assertEq(e.protocolConfig, _addr(".entry.protocolConfig"), "R-N-ENTRY: protocolConfig");
        assertEq(e.kmsGeneration, _addr(".entry.kmsGeneration"), "R-N-ENTRY: kmsGeneration");
        assertEq(e.decryption, _addr(".entry.decryption"), "R-N-ENTRY: decryption");
        assertEq(e.inputVerification, _addr(".entry.inputVerification"), "R-N-ENTRY: inputVerification");
    }

    // -----------------------------------------------------------------------------------------------------------
    // R-N-NODE-READONLY
    // -----------------------------------------------------------------------------------------------------------

    /// @dev Catalog C-G-05. R-N-NODE-READONLY: `fhevm.setAnvilMirror(false)` is called before any forge-fhevm-std
    /// fork, and `anvilMirror()` then reads false; the test is still in memory (no fork yet).
    function test_anvilMirrorIsOffBeforeAnyFork() public {
        if (!_begin(_anyScenario())) return;
        bool mirror = fhevm.anvilMirror();
        bool forked = fhevm.isForked();
        assertFalse(mirror, "R-N-NODE-READONLY: anvil mirror on");
        assertFalse(forked, "R-N-NODE-READONLY: a fork exists before the first fork of the test");
    }

    /// @dev Catalog C-G-06. R-N-NODE-READONLY: a block between D0 and D, and the last block when no other name of
    /// public.blocks gives it, are not fork blocks. Checked on the helper every test uses, through an external call.
    function test_forkBlockGuardRejectsBlocksNotNamedInPublicBlocks() public {
        if (!_begin(_anyScenario())) return;
        uint256 d0 = _blk("D0");
        uint256 d = _blk("D");
        if (d > d0 + 1) {
            try this.externalRequireAllowedBlock(d0 + 1) {
                assertTrue(false, "R-N-NODE-READONLY: a block between D0 and D was accepted");
            } catch {}
        }
        this.externalRequireAllowedBlock(d0);
        this.externalRequireAllowedBlock(d);
    }

    function externalRequireAllowedBlock(uint256 b) external view {
        _requireAllowedBlock(b);
    }

    // -----------------------------------------------------------------------------------------------------------
    // R-N-PREFLIGHT at every block of public.blocks (E-N-NODE-LOST: a lost node fails with a named message)
    // -----------------------------------------------------------------------------------------------------------

    /// @dev Catalog C-G-07. R-N-PREFLIGHT at D0 (b < D: chain id only).
    function test_preflightPassesAtD0() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("D0"));
    }

    /// @dev Catalog C-G-08. R-N-PREFLIGHT at D: chain id, ACL code, every host version equal to the F values.
    function test_preflightPassesAtD() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("D"));
    }

    /// @dev Catalog C-G-09. R-N-PREFLIGHT at S_F (F values).
    function test_preflightPassesAtSF() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("S_F"));
    }

    /// @dev Catalog C-G-10. R-N-PREFLIGHT at U - 1 = B_F (F values).
    function test_preflightPassesAtUMinus1AndBF() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("U_minus_1"));
        _preflight(_blk("B_F"));
    }

    /// @dev Catalog C-G-11. R-N-PREFLIGHT at U (N values).
    function test_preflightPassesAtU() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("U"));
    }

    /// @dev Catalog C-G-12. R-N-PREFLIGHT at S_N = B_N (N values).
    function test_preflightPassesAtSNAndBN() public {
        if (!_begin(_anyScenario())) return;
        _preflight(_blk("S_N"));
        _preflight(_blk("B_N"));
    }
}
