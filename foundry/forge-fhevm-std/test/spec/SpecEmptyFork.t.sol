// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {SpecBase} from "./SpecBase.sol";
import {SpecDapp} from "./contracts/SpecDapp.sol";

/// Spec cases on Arbitrum, a chain with no FHEVM protocol, listed under no network group: R_empty (B3) and the B17
/// refusals of a fork entered outside forge-fhevm-std. Test level `fork (arbitrum)`; every test skips when
/// `ForkBlocks.enabled("arbitrum")` is false (needs `ARBITRUM_RPC_URL`; no committed endpoint).
contract SpecEmptyForkTest is SpecBase {
    // =================================================================== section 1: B17 on an R_empty pair

    // M-003 — B17 [D-B-OTHER] ("a fork entered outside forge-fhevm-std"), [R-REFUSE-BY-NAME]
    function test_forkReselectedThroughVmAfterFhevmSelect_sdkEntryIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        uint256 forkA = fhevm.createSelectFork(c, blockNumber);
        uint256 forkB = fhevm.createSelectFork(c, blockNumber);
        fhevm.selectFork(forkB);
        vm.selectFork(forkA);
        _specEntryRefused(
            abi.encodeCall(this.specXEncryptUint64, (1, makeAddr("spec-any-dapp"), specUser)), "M-003 encrypt"
        );
    }

    // M-004 — B17, [T-MODE] classification time (the fork became active outside forge-fhevm-std)
    function test_createdForkSelectedThroughVm_sdkEntryIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        uint256 id = fhevm.createFork(c, blockNumber);
        vm.selectFork(id);
        _specEntryRefused(
            abi.encodeCall(this.specXEncryptUint64, (1, makeAddr("spec-any-dapp"), specUser)), "M-004 encrypt"
        );
    }

    // M-005 — B3 [D-B-EMPTY], [T-MODE] classification time, C5 [D-C-MEM], [R-SDK-PROOFS]
    function test_createForkThenFhevmSelectFork_isEmptyModeAndInputAccepted() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        uint256 id = fhevm.createFork(c, blockNumber);
        fhevm.selectFork(id);
        SpecDapp d = _specDeployDapp();
        euint64 x = _specIn64(d, 3);
        assertEq(plaintextOf(x), 3, "recorded cleartext of the input on R_empty != 3");
    }

    // M-008 — [T-MODE] 3, B3 [D-B-EMPTY], API spec E2
    function test_cleartextChainOnArbitrum_isEmptyModeWithRealChainId() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        uint256 realChainId = _specRpcChainId(c.rpcUrl);
        fhevm.createSelectFork(c, blockNumber);
        assertTrue(fhevm.isForked(), "isForked() false after createSelectFork");
        assertEq(block.chainid, realChainId, "the fork does not keep Arbitrum's real chain id");
        assertTrue(fhevm.hasProtocol(), "no current stack on R_empty");
    }

    // M-009 — sealed fork spec open point 8, confirmed by the owner 2026-12-07: a fork of a chain with no host
    // contracts and no entry at all is row `unresolved` of table FF ([R-FF-SELECT] gives it no entry), refused by
    // name ([R-FF-REFUSE-BY-NAME]); it is not R_empty, as the old theory had it. The chain is reached by naming it
    // (M-008: `cleartextChain`). PRIVATE HOOK: `_fhevmPrivate.createSelectFork(string, uint256)` (URL-only fork).
    function test_urlOnlyArbitrumFork_firstSdkCallIsRefused() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        _fhevmPrivate.createSelectFork(c.rpcUrl, blockNumber);
        // The dApp names the canonical local addresses: naming a dApp does not make the chain listed.
        SpecDapp d = new SpecDapp(c.acl, c.fhevmExecutor, c.kmsVerifier);
        _specEntryRefused(abi.encodeCall(this.specXEncryptUint64, (5, address(d), specUser)), "M-009 encrypt");
    }

    // M-025 — B3, [T-MODE] classification time; vm.warp / vm.roll / vm.deal are not cheats
    function test_warpRollDealBeforeFhevmSelectFork_notRefusedAndInputAccepted() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        uint256 id = fhevm.createFork(c, blockNumber);
        vm.selectFork(id);
        vm.warp(block.timestamp + 1 days);
        vm.roll(block.number + 10);
        vm.deal(specUser, 10 ether);
        fhevm.selectFork(id);
        SpecDapp d = _specDeployDapp();
        euint64 x = _specIn64(d, 9);
        assertEq(plaintextOf(x), 9, "recorded cleartext of the input != 9");
    }

    // =================================================================== section 4: C5 on R_empty

    // M-069 — C5 in R_empty, [R-SDK-PROOFS]
    function test_addOnEmptyFork_inputsAcceptedAndSumRecorded() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        fhevm.createSelectFork(c, blockNumber);
        SpecDapp d = _specDeployDapp();
        euint64 a = _specIn64(d, 3);
        euint64 b = _specIn64(d, 4);
        try d.add64(a, b) returns (euint64 sum) {
            assertEq(plaintextOf(sum), 7, "FHE.add(3, 4) on R_empty recorded != 7");
        } catch {}
    }

    // M-070 — [R-SDK-PROOFS], [R-DECRYPT] in R_empty (the M-062 flow, every type)
    function test_publicDecryptWithSignaturesOnEmptyFork_proofAcceptedAndClearRecorded() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        fhevm.createSelectFork(c, blockNumber);
        _specPublicDecryptWithSignaturesAllTypes(_specDeployDapp());
    }

    // M-071 — [D-C-SNAPSHOT], C5 in R_empty (the M-061 flow)
    function test_snapshotAndRevertOnEmptyFork_promisesHoldAcrossThem() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;
        fhevm.createSelectFork(c, blockNumber);
        _specSnapshotFlow(_specDeployDapp());
    }

    /// Encrypts x and y for `d`, takes them in (must succeed, [R-SDK-PROOFS]) and tries `FHE.add`.
    function _specTryAdd(SpecDapp d, uint64 x, uint64 y) internal returns (bool ok, euint64 sum) {
        euint64 a = _specIn64(d, x);
        euint64 b = _specIn64(d, y);
        try d.add64(a, b) returns (euint64 r) {
            (ok, sum) = (true, r);
        } catch {}
    }

    // M-072 — C5, [D-C-SELECTFORK], [T-MODE] classification at selectFork
    function test_twoEmptyForksRoundTrips_eachKeepsItsRecordedCleartexts() public {
        (bool live, FhevmChain memory c, uint256 blockNumber) = _specArbitrum();
        if (!live) return;

        uint256 forkX = fhevm.createSelectFork(c, blockNumber);
        SpecDapp dx = _specDeployDapp();
        (bool rOk, euint64 r) = _specTryAdd(dx, 3, 4);

        uint256 forkY = fhevm.createSelectFork(c, blockNumber);
        (bool sOk, euint64 s) = _specTryAdd(_specDeployDapp(), 5, 6);

        // (a) Y, then back to X; then Y again.
        fhevm.selectFork(forkY);
        fhevm.selectFork(forkX);
        if (rOk) assertEq(plaintextOf(r), 7, "(a) X lost the cleartext of r after a round trip");
        fhevm.selectFork(forkY);
        if (sOk) assertEq(plaintextOf(s), 11, "(a) Y lost the cleartext of s after a round trip");

        // (b) a third fork Z, then back to X.
        fhevm.createSelectFork(c, blockNumber);
        fhevm.selectFork(forkX);
        if (rOk) assertEq(plaintextOf(r), 7, "(b) X lost the cleartext of r after visiting Z");

        // A new flow in X: fromExternal must succeed ([R-SDK-PROOFS]); IF add succeeds THEN its sum is recorded.
        (bool newOk, euint64 sum2) = _specTryAdd(dx, 20, 22);
        if (newOk) assertEq(plaintextOf(sum2), 42, "new FHE.add in X recorded != 42");
    }
}
