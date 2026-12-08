// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
// Private test hooks (not public API): M-203, M-208 and M-209 depend on today's code.
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// API contract cases ([C-11]) on forks of Arbitrum, a chain with no FHEVM protocol (R_empty):
/// `fhevm.createSelectFork(cleartextChain("arbitrum"))` (API spec E2). Every test skips when the run has no RPC
/// URL for `arbitrum` (`ARBITRUM_RPC_URL`) or sets `FHEVM_SKIP_RPC_TESTS`. The block is `ARBITRUM_FORK_BLOCK`,
/// else a recent one (`ForkBlocks.pinnedOrRecent`); every fork takes the block form of its function.
contract ApiContractForksTest is ApiContractBase {
    function extToEuint64(bytes32 h) external view returns (euint64) {
        return toEuint64(h);
    }

    // ----- §6: handles of another chain -----

    function extCreateSelectFork(FhevmChain memory chain, uint256 blockNumber) external {
        fhevm.createSelectFork(chain, blockNumber);
    }

    // M-161 — PROPOSED rule [R-FORK-FROM-USED-MEMORY] (fix proposal FP-1).
    // Expected to FAIL until that fix exists. The test does FHE work in memory (a sum, recorded in the
    // CleartextDB), then forks Arbitrum (R_empty) in the same test. Foundry seeds the first fork from the test's
    // journal and keeps the storage slots written in memory, and forge-fhevm-std redeploys its stack at the same
    // fixed addresses, so the fork's new CleartextDB would start with the in-memory records. The target: the fork
    // is refused by name at `createSelectFork`. Today it is accepted, and `hasPlaintext` of the in-memory handle
    // answers true on the fork (measured 2026-12-05). Called through `extCreateSelectFork` so the revert is caught.
    function testCreateSelectForkAfterFheWorkInMemoryIsRefused() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        _computeSum(_deployDapp(), 3, 4);

        _assertRefused(
            abi.encodeCall(this.extCreateSelectFork, (chain, blockNumber)),
            "createSelectFork from memory after FHE work in the same test must be refused by name"
        );
    }

    // M-165 — API spec: §6 `toEuint64` (reverts for a handle minted on another chain)
    function testToEuint64OfAHandleComputedInMemoryRevertsOnAnArbitrumFork() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        bytes32 raw = euint64.unwrap(_computeSum(_deployDapp(), 3, 4));

        fhevm.createSelectFork(chain, blockNumber);

        _assertReverts(
            abi.encodeCall(this.extToEuint64, (raw)), "toEuint64(handle computed in memory) must revert on the fork"
        );
    }

    // ----- §8: HCU -----

    // M-179 — API spec: §8 (`getHCU` works on a stack this library deployed)
    function testGetHcuOfAHandleComputedOnAnArbitrumForkIsNonZero() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;

        fhevm.createSelectFork(chain, blockNumber);
        euint64 h = _computeSum(_deployDapp(), 3, 4);

        assertGt(getHCU(h), 0, "getHCU of a handle computed on the fork");
    }

    // ----- §2.1: forks -----

    // M-200 — API spec: §2.1 `createFork` (creates without selecting), `selectFork`; §2.2 `protocol`
    function testCreateForkDoesNotSelectAndSelectForkEntersTheFork() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        FhevmProtocolConfig memory local = fhevm.protocol();

        uint256 forkId = fhevm.createFork(chain, blockNumber);

        assertFalse(fhevm.isForked(), "isForked() after createFork alone");
        FhevmProtocolConfig memory beforeSelect = fhevm.protocol();
        assertEq(beforeSelect.acl, local.acl, "protocol().acl is still the local stack's");
        assertEq(beforeSelect.executor, local.executor, "protocol().executor is still the local stack's");
        assertEq(beforeSelect.kmsVerifier, local.kmsVerifier, "protocol().kmsVerifier is still the local stack's");

        fhevm.selectFork(forkId);

        assertTrue(fhevm.isForked(), "isForked() after selectFork");
        assertEq(fhevm.activeFork(), forkId, "activeFork() after selectFork");
    }

    // M-201 — API spec: §2.1 `createFork` (creates without selecting); spec C5 for the M-050 flow
    function testCreateForkAloneLeavesTheTestInMemoryForADappFlow() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;

        fhevm.createFork(chain, blockNumber);

        // The M-050 flow: no drift, `fromExternal` succeeds, the cleartext is recorded.
        ApiContractDapp dapp = _deployDapp();
        euint64 x = _storeX(dapp, 7);
        assertEq(uint256(plaintextOf(x)), 7, "plaintextOf(x)");
        assertTrue(hasPlaintext(x), "hasPlaintext(x)");
    }

    // M-202 — API spec: §2.1 `selectFork`, `activeFork`
    function testActiveForkFollowsSelectForkBetweenTwoForks() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;

        uint256 forkA = fhevm.createSelectFork(chain, blockNumber);
        assertEq(fhevm.activeFork(), forkA, "activeFork() after createSelectFork of A");
        uint256 forkB = fhevm.createSelectFork(chain, blockNumber);
        assertEq(fhevm.activeFork(), forkB, "activeFork() after createSelectFork of B");
        assertTrue(forkA != forkB, "two forks, two ids");

        fhevm.selectFork(forkA);
        assertEq(fhevm.activeFork(), forkA, "activeFork() after selectFork(A)");
        fhevm.selectFork(forkB);
        assertEq(fhevm.activeFork(), forkB, "activeFork() after selectFork(B)");
        fhevm.selectFork(forkA);
        assertEq(fhevm.activeFork(), forkA, "activeFork() after selectFork(A) again");
    }

    // M-203 — API spec: §12.3 `activeForkChecked` (PRIVATE HOOK: depends on today's code)
    function testActiveForkCheckedReturnsTheForkIdAfterCreateSelectFork() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;

        uint256 forkId = fhevm.createSelectFork(chain, blockNumber);

        assertEq(_fhevmPrivate.activeForkChecked(), forkId, "activeForkChecked()");
    }

    // M-203 — API spec: §12.3 `activeForkChecked` (PRIVATE HOOK: depends on today's code), §2 (fork drift)
    function testActiveForkCheckedRevertsAfterVmSelectForkToAnotherFork() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        fhevm.createSelectFork(chain, blockNumber);
        uint256 other = fhevm.createFork(chain, blockNumber);

        vm.selectFork(other);

        try _fhevmPrivate.activeForkChecked() returns (uint256) {
            assertTrue(false, "activeForkChecked() returned on a drifted fork");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "FORK DRIFT: empty error data");
        }
    }

    // ----- §2.3: snapshots -----

    // M-206 — API spec: §2.3 `snapshotState` / `revertToState` (they reconcile forge's fork pointer)
    // The SDK entry is `hasPlaintext` of the zero handle: it never reverts for its own reasons (API spec §6, E4),
    // so a revert here is the drift check.
    function testRevertToStateAcrossASelectForkLeavesNoForkDriftAtTheNextSdkEntry() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        uint256 forkA = fhevm.createSelectFork(chain, blockNumber);
        uint256 forkB = fhevm.createFork(chain, blockNumber);
        assertTrue(forkA != forkB, "two forks, two ids");

        uint256 snapshotId = fhevm.snapshotState();
        fhevm.selectFork(forkB);
        fhevm.revertToState(snapshotId);

        assertFalse(hasPlaintext(euint64.wrap(bytes32(0))), "an SDK entry after revertToState");
    }

    // ----- §12.2: URL-only forks -----

    // M-208 — API spec: §12.2 `createSelectFork(string, uint256)`, `registerFork`; §12.3 `isForkRegistered`
    // (PRIVATE HOOKS: depends on today's code)
    function testRegisterForkNamesTheStackOfAUrlOnlyFork() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        uint256 forkId = _fhevmPrivate.createSelectFork(chain.rpcUrl, blockNumber);

        _fhevmPrivate.registerFork(forkId, chain);

        assertTrue(_fhevmPrivate.isForkRegistered(forkId), "isForkRegistered(forkId)");
        assertTrue(fhevm.hasProtocol(), "hasProtocol()");
    }

    // M-209 — API spec: §12.2 `registerFork` (names the stack of the ACTIVE URL-only fork), §10 ("fork registered
    // while inactive": rendered-message revert). PRIVATE HOOKS: depends on today's code.
    function testRegisterForkOfAForkThatIsNotActiveIsRefused() public {
        (bool enabled, FhevmChain memory chain, uint256 blockNumber) = _arbitrumFork();
        if (!enabled) return;
        uint256 inactive = _fhevmPrivate.createFork(chain.rpcUrl, blockNumber);
        uint256 active = _fhevmPrivate.createSelectFork(chain.rpcUrl, blockNumber);
        assertTrue(inactive != active, "two forks, two ids");

        try _fhevmPrivate.registerFork(inactive, chain) {
            assertTrue(false, "registerFork returned for a fork that is not active");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "registerFork of an inactive fork: empty error data");
        }
    }
}
