// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHEVM_MAINNET_GROUP, FHEVM_TESTNET_GROUP, FHEVM_LOCAL_GROUP} from "../../pkg/src/StdFhevmChains.sol";
import {FHEVM_DEVNET_GROUP} from "../../pkg/src/_private/FhevmPrivateGroups.sol";
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../shared/FHETestFixtures.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {SpecBase} from "./SpecBase.sol";
import {SpecDapp} from "./contracts/SpecDapp.sol";
import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {DevnetChainsRegistry} from "../shared/DevnetChains.sol";

/// Spec cases of catalog section 1 on live networks: the refusals table B decides before H₀ (B1, B1a, B4, B17), so
/// each holds for every H₀. Observable of a refusal: a revert with non-empty error data ([R-REFUSE-BY-NAME]); the
/// text is not asserted ([W-WRONG-REMEDY] OPEN). Test level `fork`; each test skips when its RPC is not configured.
contract SpecRefusalsTest is SpecBase, DevnetChainsRegistry {
    /// Sepolia with its two stacks, as the cases below were written for: the devnet one is not built in
    /// (fix proposal FP-9), so it is registered.
    function setUp() public override(SpecBase, TestFhevm) {
        super.setUp();
        registerDevnetChains();
    }

    // =================================================================== helpers

    function _specCodeless() internal returns (address) {
        return makeAddr("spec-codeless-address");
    }

    /// The M-019 variants: 0/1 executor code-less/zero, 2/3 input verifier, 4/5 KMS verifier, 6/7 protocol config,
    /// 8 `kmsGeneration` replaced by a code-less non-zero address.
    function _specM019Entry(FhevmChain memory c, uint256 variant) internal returns (FhevmChain memory e) {
        e = _specCopy(c);
        address bad = variant % 2 == 0 ? _specCodeless() : address(0);
        if (variant == 0 || variant == 1) e.fhevmExecutor = bad;
        else if (variant == 2 || variant == 3) e.inputVerifier = bad;
        else if (variant == 4 || variant == 5) e.kmsVerifier = bad;
        else if (variant == 6 || variant == 7) e.protocolConfig = bad;
        else e.kmsGeneration = _specCodeless();
    }

    /// The BNB Smart Chain entry (chain 56, `mainnet` group; its alias is read from the table).
    function _specBnb() internal returns (bool live, FhevmChain memory e, uint256 blockNumber) {
        FhevmChain[] memory all = getFhevmChains(56);
        bool found;
        for (uint256 i = 0; i < all.length; i++) {
            if (_specSameString(all[i].fhevmGroup, FHEVM_MAINNET_GROUP)) {
                e = all[i];
                found = true;
                break;
            }
        }
        if (!found) {
            _specSkip("no chain-table entry for chain 56 under the mainnet group");
            return (false, e, 0);
        }
        if (!ForkBlocks.enabled(e.chainAlias)) {
            _specSkip(string.concat("no RPC URL for ", e.chainAlias, " or FHEVM_SKIP_RPC_TESTS set"));
            return (false, e, 0);
        }
        e = ForkBlocks.withPrivateRpc(e, e.chainAlias);
        blockNumber = ForkBlocks.recent(e.rpcUrl);
        live = true;
    }

    /// A chain-table entry under a network group whose `kmsGeneration` is non-zero (Sepolia `testnet` first), with
    /// a reachable RPC.
    function _specCanonicalEntry() internal returns (bool live, FhevmChain memory e, uint256 blockNumber) {
        FhevmChain memory sepolia = getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia");
        if (sepolia.kmsGeneration != address(0) && ForkBlocks.enabled("sepolia")) {
            e = sepolia;
        } else {
            FhevmChain[] memory all = fhevmChains();
            for (uint256 i = 0; i < all.length; i++) {
                if (
                    all[i].kmsGeneration != address(0) && !_specSameString(all[i].fhevmGroup, FHEVM_LOCAL_GROUP)
                        && ForkBlocks.enabled(all[i].chainAlias)
                ) {
                    e = all[i];
                    break;
                }
            }
        }
        if (e.kmsGeneration == address(0)) {
            _specSkip("no reachable chain-table entry with a non-zero kmsGeneration");
            return (false, e, 0);
        }
        e = ForkBlocks.withPrivateRpc(e, e.chainAlias);
        blockNumber = ForkBlocks.recent(e.rpcUrl);
        live = true;
    }

    /// The Sepolia testnet entry carrying the devnet entry's `kmsGeneration` (M-221), when both are non-zero and
    /// distinct.
    function _specTestnetWithDevnetKmsGeneration()
        internal
        returns (bool live, FhevmChain memory e, uint256 blockNumber)
    {
        (live, e, blockNumber) = _specSepolia();
        if (!live) return (false, e, 0);
        address devnetKmsGeneration = getFhevmChain(FHEVM_DEVNET_GROUP, "sepolia").kmsGeneration;
        if (
            e.kmsGeneration == address(0) || devnetKmsGeneration == address(0) || e.kmsGeneration == devnetKmsGeneration
        ) {
            _specSkip("M-221 needs distinct non-zero kmsGeneration in the Sepolia testnet and devnet entries");
            return (false, e, 0);
        }
        e.kmsGeneration = devnetKmsGeneration;
    }

    /// `createFork` returns (never refuses, [T-MODE] classification time); the activating `fhevm.selectFork` is
    /// refused.
    function _specCreateForkThenSelectRefused(FhevmChain memory e, uint256 blockNumber, string memory what) internal {
        uint256 id = fhevm.createFork(e, blockNumber);
        _specSelectForkRefused(id, what);
    }

    /// A URL-only fork (PRIVATE HOOK `_fhevmPrivate.createSelectFork(string, uint256)`): either the fork call or the
    /// first SDK entry `entryCall` is refused ([W-LAZY-PREPARE] OPEN: which of the two is not asserted).
    function _specUrlOnlyRefused(string memory url, uint256 blockNumber, bytes memory entryCall, string memory what)
        internal
    {
        try _fhevmPrivate.createSelectFork(url, blockNumber) returns (uint256) {
            _specEntryRefused(entryCall, what);
        } catch (bytes memory err) {
            _specAssertRefused(false, err, what);
        }
    }

    function _specSomeHandle() internal pure returns (bytes32[] memory hs) {
        hs = new bytes32[](1);
        hs[0] = keccak256("forge-fhevm-std.spec.some-handle");
    }

    // =================================================================== B17: a fork entered outside forge-fhevm-std

    // M-002 (a) — B17 [D-B-OTHER], [T-MODE] (fits none of 2–7), [R-REFUSE-BY-NAME]
    function test_vmForkFromMemoryThenEncrypt_isRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        SpecDapp d = _specDeployDapp();
        vm.createSelectFork(c.rpcUrl, blockNumber);
        _specEntryRefused(abi.encodeCall(this.specXEncryptUint64, (1, address(d), specUser)), "M-002(a) encrypt");
    }

    // M-002 (b) — B17 [D-B-OTHER], [T-MODE] (fits none of 2–7), [R-REFUSE-BY-NAME]
    function test_vmForkFromMemoryThenPlaintextOfEarlierHandle_isRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        SpecDapp d = _specDeployDapp();
        euint64 h = _specIn64(d, 7);
        vm.createSelectFork(c.rpcUrl, blockNumber);
        _specEntryRefused(abi.encodeCall(this.specXPlaintextOf64, (h)), "M-002(b) plaintextOf");
    }

    // =================================================================== B1a / B4 at block 1 (archive RPC)

    // M-006 — B1a [D-B-ENTRY-MISMATCH], [R-ENTRY-MATCH], [R-REFUSE-BY-NAME] (Sepolia testnet entry)
    function test_sepoliaTestnetEntryAtBlockOne_createSelectForkIsRefused() public {
        if (!_specArchive("sepolia", "SEPOLIA_RPC_URL")) return;
        FhevmChain memory c = ForkBlocks.withPrivateRpc(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), "sepolia");
        _specCreateSelectForkRefused(c, 1, "M-006 sepolia testnet entry at block 1");
    }

    // M-006 — B1a [D-B-ENTRY-MISMATCH], [R-ENTRY-MATCH], [R-REFUSE-BY-NAME] (Ethereum mainnet entry)
    function test_mainnetEntryAtBlockOne_createSelectForkIsRefused() public {
        if (!_specArchive("mainnet", "MAINNET_RPC_URL")) return;
        FhevmChain memory c = ForkBlocks.withPrivateRpc(getFhevmChain(FHEVM_MAINNET_GROUP, "mainnet"), "mainnet");
        _specCreateSelectForkRefused(c, 1, "M-006 mainnet entry at block 1");
    }

    // M-007 — [T-MODE] 2 before 3, B4 [D-B-REFUSED]
    function test_cleartextChainSepoliaAtBlockOne_isRefusedNotEmptyMode() public {
        if (!_specArchive("sepolia", "SEPOLIA_RPC_URL")) return;
        FhevmChain memory c = ForkBlocks.withPrivateRpc(cleartextChain("sepolia"), "sepolia");
        _specCreateSelectForkRefused(c, 1, "M-007 cleartextChain(sepolia) at block 1");
    }

    // =================================================================== B1: R_unresolved

    // M-011 — [T-MODE] 4, B1 [D-B-UNRESOLVED], [R-RESOLVE], API spec E8, [R-REFUSE-BY-NAME]
    // PRIVATE HOOK: URL-only fork; depends on today's code.
    function test_urlOnlySepoliaForkFirstEntryNamesNoDapp_isRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        _specUrlOnlyRefused(
            c.rpcUrl,
            blockNumber,
            abi.encodeCall(this.specXDecryptPublicArray, (_specSomeHandle())),
            "M-011 URL-only Sepolia fork, entry names no dApp"
        );
    }

    // M-217 — [R-RESOLVE], B1, [T-MODE] 4 (a default group with no Sepolia entry selects nothing)
    // PRIVATE HOOK: URL-only fork; depends on today's code.
    function test_defaultGroupWithoutSepoliaEntryThenUrlOnlyFork_isRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        (bool setOk,) =
            address(this).call(abi.encodeCall(this.specXSetDefaultFhevmGroup, ("sepolia", FHEVM_MAINNET_GROUP)));
        if (!setOk) return; // IF setDefaultFhevmGroup returns THEN …
        _specUrlOnlyRefused(
            c.rpcUrl,
            blockNumber,
            abi.encodeCall(this.specXDecryptPublicArray, (_specSomeHandle())),
            "M-217 default group mainnet, URL-only Sepolia fork"
        );
    }

    // M-013 — [R-ACL-LISTED], B1, [R-REFUSE-BY-NAME] (URL-only fork, dApp names an ACL no Sepolia entry has)
    // PRIVATE HOOK: URL-only fork; depends on today's code.
    function test_urlOnlySepoliaForkDappWithUnlistedAcl_isRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        try _fhevmPrivate.createSelectFork(c.rpcUrl, blockNumber) returns (uint256) {
            SpecDapp helper = new SpecDapp(makeAddr("spec-unlisted-acl"), c.fhevmExecutor, c.kmsVerifier);
            _specEntryRefused(
                abi.encodeCall(this.specXEncryptUint64, (1, address(helper), specUser)), "M-013 encrypt for the helper"
            );
        } catch (bytes memory err) {
            _specAssertRefused(false, err, "M-013 URL-only createSelectFork");
        }
    }

    /// M-014 flow. A dApp configured with an ACL no entry has, named on a fork started with the testnet entry.
    /// Production (FHEVM + SDK) never reads a dApp's config: the encryption succeeds, and the dApp fails at its
    /// own FHE call. Here `FHE.allowThis` calls the code-less ACL of its config, an empty revert (the fix proposals
    /// FP-2, owner decision 2026-12-07). Returns whether `createSelectFork` returned.
    function _specUnlistedAclFlow(string memory what) internal returns (bool forked) {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return false;
        try fhevm.createSelectFork(c, blockNumber) returns (uint256) {
            forked = true;
        } catch (bytes memory err) {
            // A refusal of createSelectFork itself (table B for the deployment's H₀) must be named.
            _specAssertRefused(false, err, string.concat(what, " createSelectFork"));
            return false;
        }
        SpecDapp helper = new SpecDapp(makeAddr("spec-unlisted-acl"), c.fhevmExecutor, c.kmsVerifier);
        (externalEuint64 x, bytes memory proof) = encryptUint64(1, address(helper), specUser);
        vm.prank(specUser);
        (bool ok, bytes memory ret) = address(helper).call(abi.encodeCall(SpecDapp.in64, (x, proof)));
        assertFalse(ok, string.concat(what, ": the helper fails at its own FHE call"));
        assertEq(ret.length, 0, string.concat(what, ": empty revert, the ACL of its config has no code"));
    }

    // M-014 — FP-2 (production behaviour): the first call naming a dApp with an unlisted ACL is not refused
    function test_sepoliaForkFirstCallNamingUnlistedAcl_encryptSucceedsAndTheDappReverts() public {
        _specUnlistedAclFlow("M-014");
    }

    // M-015 — FP-2 (production behaviour): the fork is not refused afterwards; a later call naming a listed
    // dApp succeeds
    function test_afterUnlistedAclDappFailed_entryNamingListedAclSucceeds() public {
        if (!ForkBlocks.enabled("sepolia")) {
            _specSkip("no RPC URL for sepolia or FHEVM_SKIP_RPC_TESTS set");
            return;
        }
        if (!_specUnlistedAclFlow("M-015 (M-014 part)")) {
            _specSkip("createSelectFork was refused: M-015's premise (the M-014 flow on a live fork) is not met");
            return;
        }
        (bool ok,) = address(this)
            .call(abi.encodeCall(this.specXEncryptUint64, (1, FHETestFixtures.SEPOLIA, FHETestFixtures.SENDER)));
        assertTrue(ok, "M-015 later entry naming FHETestFixtures.SEPOLIA succeeds");
    }

    // =================================================================== B1a: the entry disagrees with the chain

    // M-017 — B1a [D-B-ENTRY-MISMATCH], [R-ENTRY-MATCH] (ACL with no code, entry set with setFhevmChain)
    function test_tableEntryWithCodelessAcl_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        c.acl = _specCodeless();
        setFhevmChain("sepolia", c);
        _specCreateSelectForkRefused(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), blockNumber, "M-017");
    }

    // M-018 — B1a ("another chain id")
    function test_sepoliaEntryWithChainIdOne_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        c.chainId = 1;
        _specCreateSelectForkRefused(c, blockNumber, "M-018");
    }

    function _specM019(uint256 variant, string memory what) internal {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        _specCreateSelectForkRefused(_specM019Entry(c, variant), blockNumber, what);
    }

    // M-019 — B1a ("addresses with no code where the entry expects a stack") (executor code-less)
    function test_sepoliaEntryWithCodelessExecutor_createSelectForkIsRefused() public {
        _specM019(0, "M-019 executor code-less");
    }

    // M-019 — B1a (executor zero)
    function test_sepoliaEntryWithZeroExecutor_createSelectForkIsRefused() public {
        _specM019(1, "M-019 executor zero");
    }

    // M-019 — B1a (input verifier code-less)
    function test_sepoliaEntryWithCodelessInputVerifier_createSelectForkIsRefused() public {
        _specM019(2, "M-019 inputVerifier code-less");
    }

    // M-019 — B1a (input verifier zero)
    function test_sepoliaEntryWithZeroInputVerifier_createSelectForkIsRefused() public {
        _specM019(3, "M-019 inputVerifier zero");
    }

    // M-019 — B1a (KMS verifier code-less)
    function test_sepoliaEntryWithCodelessKmsVerifier_createSelectForkIsRefused() public {
        _specM019(4, "M-019 kmsVerifier code-less");
    }

    // M-019 — B1a (KMS verifier zero)
    function test_sepoliaEntryWithZeroKmsVerifier_createSelectForkIsRefused() public {
        _specM019(5, "M-019 kmsVerifier zero");
    }

    // M-019 — B1a (protocol config code-less)
    function test_sepoliaEntryWithCodelessProtocolConfig_createSelectForkIsRefused() public {
        _specM019(6, "M-019 protocolConfig code-less");
    }

    // M-019 — B1a (protocol config zero)
    function test_sepoliaEntryWithZeroProtocolConfig_createSelectForkIsRefused() public {
        _specM019(7, "M-019 protocolConfig zero");
    }

    // M-019 — B1a (kmsGeneration replaced by a code-less non-zero address)
    function test_sepoliaEntryWithCodelessKmsGeneration_createSelectForkIsRefused() public {
        _specM019(8, "M-019 kmsGeneration code-less");
    }

    // M-020 — B1a ("a kmsGeneration the chain does not have"), [F-FORK2-KMSGEN]
    function test_bnbEntryWithNonZeroKmsGeneration_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specBnb();
        if (!live) return;
        e.kmsGeneration = _specCodeless();
        _specCreateSelectForkRefused(e, blockNumber, "M-020");
    }

    // M-225 — the "almost fires" twin of M-020: B1a [D-B-ENTRY-MISMATCH] does not fire for the real entry.
    // The built-in BNB Smart Chain entry (mainnet group, non-canonical, `kmsGeneration = 0`), unchanged, must be
    // accepted: M-020's refusal is about the corrupted `kmsGeneration`, not about BNB. Holds while BNB runs F:
    // measured 2026-12-05 (the M-020 fork was prepared); if BNB moves to another generation, table B decides.
    function test_bnbOfficialEntry_createSelectForkIsNotRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specBnb();
        if (!live) return;
        try fhevm.createSelectFork(e, blockNumber) returns (uint256) {
            assertTrue(fhevm.isForked(), "M-225: the fork is active after createSelectFork");
        } catch (bytes memory err) {
            emit log_named_bytes("M-225 refusal", err);
            fail("M-225: the real BNB entry was refused");
        }
    }

    // M-021 — B1a ("a local entry on a chain that runs a production host stack"), API spec E3
    function test_cleartextChainSepoliaAtRecentBlock_createSelectForkIsRefused() public {
        if (!ForkBlocks.enabled("sepolia")) {
            _specSkip("no RPC URL for sepolia or FHEVM_SKIP_RPC_TESTS set");
            return;
        }
        FhevmChain memory c = ForkBlocks.withPrivateRpc(cleartextChain("sepolia"), "sepolia");
        uint256 blockNumber = ForkBlocks.pinnedOrRecent(c.rpcUrl, "SEPOLIA_FORK_BLOCK");
        _specCreateSelectForkRefused(c, blockNumber, "M-021");
    }

    // M-022 — B1a, [R-ENTRY-MATCH] ("a kmsGeneration different from the chain's, including zero on a chain that
    // has one")
    function test_canonicalEntryWithZeroKmsGeneration_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specCanonicalEntry();
        if (!live) return;
        e.kmsGeneration = address(0);
        _specCreateSelectForkRefused(e, blockNumber, "M-022");
    }

    // M-221 — B1a ("a kmsGeneration different from the chain's"), non-zero form
    function test_sepoliaTestnetEntryWithDevnetKmsGeneration_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specTestnetWithDevnetKmsGeneration();
        if (!live) return;
        _specCreateSelectForkRefused(e, blockNumber, "M-221");
    }

    // =================================================================== FP-4: one deployment, canonical kmsGeneration

    /// The Sepolia testnet entry with one host contract taken from the devnet entry of the same chain:
    /// 0 acl, 1 fhevmExecutor, 2 inputVerifier, 3 kmsVerifier, 4 protocolConfig. Every address has code.
    function _specMixedEntry(uint256 variant) internal returns (bool live, FhevmChain memory e, uint256 blockNumber) {
        (live, e, blockNumber) = _specSepolia();
        if (!live) return (false, e, 0);
        FhevmChain memory devnet = getFhevmChain(FHEVM_DEVNET_GROUP, "sepolia");
        if (variant == 0) e.acl = devnet.acl;
        else if (variant == 1) e.fhevmExecutor = devnet.fhevmExecutor;
        else if (variant == 2) e.inputVerifier = devnet.inputVerifier;
        else if (variant == 3) e.kmsVerifier = devnet.kmsVerifier;
        else e.protocolConfig = devnet.protocolConfig;
    }

    function _specMixed(uint256 variant, string memory what) internal {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specMixedEntry(variant);
        if (!live) return;
        _specCreateSelectForkRefused(e, blockNumber, what);
    }

    // FP-4 — [R-FF-ENTRY-MATCH] ("its addresses ... are those of the deployment it names"), [R-TOPO-DISJOINT]
    function test_sepoliaTestnetEntryWithDevnetAcl_createSelectForkIsRefused() public {
        _specMixed(0, "FP-4 testnet entry with devnet acl");
    }

    // FP-4 — [R-FF-ENTRY-MATCH], [R-TOPO-DISJOINT]
    function test_sepoliaTestnetEntryWithDevnetExecutor_createSelectForkIsRefused() public {
        _specMixed(1, "FP-4 testnet entry with devnet fhevmExecutor");
    }

    // FP-4 — [R-FF-ENTRY-MATCH], [R-TOPO-DISJOINT]
    function test_sepoliaTestnetEntryWithDevnetInputVerifier_createSelectForkIsRefused() public {
        _specMixed(2, "FP-4 testnet entry with devnet inputVerifier");
    }

    // FP-4 — [R-FF-ENTRY-MATCH], [R-TOPO-DISJOINT]
    function test_sepoliaTestnetEntryWithDevnetKmsVerifier_createSelectForkIsRefused() public {
        _specMixed(3, "FP-4 testnet entry with devnet kmsVerifier");
    }

    // FP-4 — [R-FF-ENTRY-MATCH], [R-TOPO-DISJOINT]
    function test_sepoliaTestnetEntryWithDevnetProtocolConfig_createSelectForkIsRefused() public {
        _specMixed(4, "FP-4 testnet entry with devnet protocolConfig");
    }

    // FP-4 — [R-TOPO-CANONICAL-ONLY]: a non-canonical chain has no KMSGeneration, even at an address with code (the
    // entry's own protocolConfig), so the code check alone does not refuse it.
    function test_bnbEntryWithKmsGenerationThatHasCode_createSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specBnb();
        if (!live) return;
        e.kmsGeneration = e.protocolConfig;
        _specCreateSelectForkRefused(e, blockNumber, "FP-4 bnb entry with a kmsGeneration that has code");
    }

    // FP-4 — the "almost fires" twin of M-018, M-022, M-221: the built-in Sepolia testnet entry, unchanged, is accepted.
    function test_sepoliaTestnetOfficialEntry_createSelectForkIsNotRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        try fhevm.createSelectFork(e, blockNumber) returns (uint256) {
            assertTrue(fhevm.isForked(), "FP-4: the fork is active after createSelectFork");
        } catch (bytes memory err) {
            emit log_named_bytes("FP-4 refusal", err);
            fail("FP-4: the real Sepolia testnet entry was refused");
        }
    }

    // FP-4 — the "almost fires" twin of M-018: chain id 0 is filled from the fork, not refused.
    function test_sepoliaTestnetEntryWithChainIdZero_createSelectForkIsNotRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        e.chainId = 0;
        try fhevm.createSelectFork(e, blockNumber) returns (uint256) {
            assertTrue(fhevm.isForked(), "FP-4: the fork is active after createSelectFork");
        } catch (bytes memory err) {
            emit log_named_bytes("FP-4 refusal", err);
            fail("FP-4: the Sepolia testnet entry with chain id 0 was refused");
        }
    }

    // =================================================================== B17 before classification

    // M-024 (a) — LIMITATION [L-STORAGE-WRITE], [E-STORAGE-WRITE].
    // INVENTORY TEST, skipped on purpose: it documents the limitation, it is not a promise. It forks Sepolia, enters
    // the fork through `vm`, writes an unused slot of the chain's ACL with `vm.store`, then calls `fhevm.selectFork`
    // and expects a refusal. forge-fhevm-std cannot detect a storage write made before it classifies the fork, so
    // the refusal does not come (measured 2026-12-05: the call returns). Run without the skip to see it fail.
    // A change to the ACL's CODE is detected: see M-024 (b) below, which passes.
    function test_limitation_storeIntoAclBeforeFhevmSelectFork_isNotDetected() public {
        vm.skip(true, "LIMITATION [L-STORAGE-WRITE]: a storage write before classification is not detected");
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        uint256 id = fhevm.createFork(c, blockNumber);
        vm.selectFork(id);
        vm.store(c.acl, keccak256("forge-fhevm-std.spec.slot"), bytes32(uint256(0xdead)));
        _specSelectForkRefused(id, "M-024(a) vm.store into the ACL");
    }

    // M-024 (b) — [T-MODE] (modified before classification), B17 [D-B-OTHER], [E-MODIFIED-FORK], [T-PRODUCTION]
    function test_etchAclBeforeFhevmSelectFork_selectForkIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        uint256 id = fhevm.createFork(c, blockNumber);
        vm.selectFork(id);
        vm.etch(c.acl, hex"600160005260206000f3");
        _specSelectForkRefused(id, "M-024(b) vm.etch of the ACL");
    }

    // =================================================================== classification time: createFork never refuses

    // M-026 — [T-MODE] classification time ("createFork alone never refuses"), B1a
    function test_createForkWithChainIdOneEntry_returnsAndSelectForkIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        c.chainId = 1;
        _specCreateForkThenSelectRefused(c, blockNumber, "M-026");
    }

    // M-219 — [T-MODE] classification time, B1a (the M-017 entry)
    function test_createForkWithCodelessAclTableEntry_returnsAndSelectForkIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        c.acl = _specCodeless();
        setFhevmChain("sepolia", c);
        _specCreateForkThenSelectRefused(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), blockNumber, "M-219/M-017");
    }

    function _specM219M019(uint256 variant, string memory what) internal {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specSepolia();
        if (!live) return;
        _specCreateForkThenSelectRefused(_specM019Entry(c, variant), blockNumber, what);
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: executor code-less)
    function test_createForkWithCodelessExecutor_returnsAndSelectForkIsRefused() public {
        _specM219M019(0, "M-219/M-019 executor code-less");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: executor zero)
    function test_createForkWithZeroExecutor_returnsAndSelectForkIsRefused() public {
        _specM219M019(1, "M-219/M-019 executor zero");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: input verifier code-less)
    function test_createForkWithCodelessInputVerifier_returnsAndSelectForkIsRefused() public {
        _specM219M019(2, "M-219/M-019 inputVerifier code-less");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: input verifier zero)
    function test_createForkWithZeroInputVerifier_returnsAndSelectForkIsRefused() public {
        _specM219M019(3, "M-219/M-019 inputVerifier zero");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: KMS verifier code-less)
    function test_createForkWithCodelessKmsVerifier_returnsAndSelectForkIsRefused() public {
        _specM219M019(4, "M-219/M-019 kmsVerifier code-less");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: KMS verifier zero)
    function test_createForkWithZeroKmsVerifier_returnsAndSelectForkIsRefused() public {
        _specM219M019(5, "M-219/M-019 kmsVerifier zero");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: protocol config code-less)
    function test_createForkWithCodelessProtocolConfig_returnsAndSelectForkIsRefused() public {
        _specM219M019(6, "M-219/M-019 protocolConfig code-less");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: protocol config zero)
    function test_createForkWithZeroProtocolConfig_returnsAndSelectForkIsRefused() public {
        _specM219M019(7, "M-219/M-019 protocolConfig zero");
    }

    // M-219 — [T-MODE] classification time, B1a (M-019 entry: kmsGeneration code-less)
    function test_createForkWithCodelessKmsGeneration_returnsAndSelectForkIsRefused() public {
        _specM219M019(8, "M-219/M-019 kmsGeneration code-less");
    }

    // M-219 — [T-MODE] classification time, B1a (the M-020 entry)
    function test_createForkWithBnbNonZeroKmsGeneration_returnsAndSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specBnb();
        if (!live) return;
        e.kmsGeneration = _specCodeless();
        _specCreateForkThenSelectRefused(e, blockNumber, "M-219/M-020");
    }

    // M-219 — [T-MODE] classification time, B1a (the M-021 entry)
    function test_createForkWithCleartextChainSepolia_returnsAndSelectForkIsRefused() public {
        if (!ForkBlocks.enabled("sepolia")) {
            _specSkip("no RPC URL for sepolia or FHEVM_SKIP_RPC_TESTS set");
            return;
        }
        FhevmChain memory c = ForkBlocks.withPrivateRpc(cleartextChain("sepolia"), "sepolia");
        uint256 blockNumber = ForkBlocks.pinnedOrRecent(c.rpcUrl, "SEPOLIA_FORK_BLOCK");
        _specCreateForkThenSelectRefused(c, blockNumber, "M-219/M-021");
    }

    // M-219 — [T-MODE] classification time, B1a (the M-022 entry)
    function test_createForkWithCanonicalEntryZeroKmsGeneration_returnsAndSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specCanonicalEntry();
        if (!live) return;
        e.kmsGeneration = address(0);
        _specCreateForkThenSelectRefused(e, blockNumber, "M-219/M-022");
    }

    // M-219 — [T-MODE] classification time, B1a (the M-221 entry)
    function test_createForkWithTestnetEntryDevnetKmsGeneration_returnsAndSelectForkIsRefused() public {
        (bool live, FhevmChain memory e, uint256 blockNumber) = _specTestnetWithDevnetKmsGeneration();
        if (!live) return;
        _specCreateForkThenSelectRefused(e, blockNumber, "M-219/M-221");
    }

    // M-220 — [T-MODE] classification time, B1a (Sepolia testnet entry at block 1, archive RPC)
    function test_createForkWithTestnetEntryAtBlockOne_returnsAndSelectForkIsRefused() public {
        if (!_specArchive("sepolia", "SEPOLIA_RPC_URL")) return;
        FhevmChain memory c = ForkBlocks.withPrivateRpc(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), "sepolia");
        _specCreateForkThenSelectRefused(c, 1, "M-220 testnet entry at block 1");
    }

    // M-220 — [T-MODE] classification time, B4 (cleartextChain("sepolia") at block 1, archive RPC)
    function test_createForkWithCleartextChainSepoliaAtBlockOne_returnsAndSelectForkIsRefused() public {
        if (!_specArchive("sepolia", "SEPOLIA_RPC_URL")) return;
        FhevmChain memory c = ForkBlocks.withPrivateRpc(cleartextChain("sepolia"), "sepolia");
        _specCreateForkThenSelectRefused(c, 1, "M-220 cleartextChain(sepolia) at block 1");
    }
}
