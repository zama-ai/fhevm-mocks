// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint64} from "encrypted-types/EncryptedTypes.sol";
// Private test hooks (not public API): every test of this file depends on today's code.
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {ApiContractBase} from "./ApiContractBase.sol";

/// API contract cases ([C-11]): PRIVATE HOOKS of `_fhevmPrivate` on the in-memory stack (API spec §12.1, §12.4).
/// "Internal and unsupported": these tests depend on today's code. No fork.
contract ApiContractPrivateHooksTest is ApiContractBase {
    // ----- §12.4: the hooks behind the unknown-handle cheats are fork only -----

    // M-168 — API spec: §12.4 `seedCleartext` (PRIVATE HOOK; refused by name in memory)
    function testSeedCleartextInMemoryIsRefused() public {
        bytes32 raw = _computedHandle();

        try _fhevmPrivate.seedCleartext(raw, 1) {
            assertTrue(false, "seedCleartext returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "seedCleartext: empty error data");
        }
    }

    // M-168 — API spec: §12.4 `unsetCleartext` (PRIVATE HOOK; refused by name in memory)
    function testUnsetCleartextInMemoryIsRefused() public {
        bytes32 raw = _computedHandle();

        try _fhevmPrivate.unsetCleartext(raw) {
            assertTrue(false, "unsetCleartext returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "unsetCleartext: empty error data");
        }
    }

    // M-168 — API spec: §12.4 `useFixedUnknownHandle` (PRIVATE HOOK; refused by name in memory)
    function testUseFixedUnknownHandleInMemoryIsRefused() public {
        uint8 fheType = tvUint64(0)._t;

        try _fhevmPrivate.useFixedUnknownHandle(fheType, 1) {
            assertTrue(false, "useFixedUnknownHandle returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "useFixedUnknownHandle: empty error data");
        }
    }

    // M-168 — API spec: §12.4 `clearUnknownHandlePolicy` (PRIVATE HOOK; refused by name in memory)
    function testClearUnknownHandlePolicyInMemoryIsRefused() public {
        uint8 fheType = tvUint64(0)._t;

        try _fhevmPrivate.clearUnknownHandlePolicy(fheType) {
            assertTrue(false, "clearUnknownHandlePolicy returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "clearUnknownHandlePolicy: empty error data");
        }
    }

    // M-168 — API spec: §12.4 `clearAllUnknownHandlePolicies` (PRIVATE HOOK; refused by name in memory)
    function testClearAllUnknownHandlePoliciesInMemoryIsRefused() public {
        try _fhevmPrivate.clearAllUnknownHandlePolicies() {
            assertTrue(false, "clearAllUnknownHandlePolicies returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "clearAllUnknownHandlePolicies: empty error data");
        }
    }

    // M-168 — API spec: §12.4 `useDeterministicUnknownHandles` (PRIVATE HOOK; refused by name in memory)
    function testUseDeterministicUnknownHandlesInMemoryIsRefused() public {
        try _fhevmPrivate.useDeterministicUnknownHandles() {
            assertTrue(false, "useDeterministicUnknownHandles returned in memory");
        } catch (bytes memory data) {
            assertGt(data.length, 0, "useDeterministicUnknownHandles: empty error data");
        }
    }

    // ----- §12.1: the verifier path -----

    // M-211 — API spec: §12.1 `useCleartextVerifier` (PRIVATE HOOK; true on a cleartext stack)
    function testUseCleartextVerifierInMemoryIsTrue() public view {
        assertTrue(_fhevmPrivate.useCleartextVerifier(), "useCleartextVerifier() in memory");
    }

    // M-213 — API spec: §12.1 `setForceProductionPath` (PRIVATE HOOK; true forces the rebuilt path)
    function testForcedProductionPathInMemoryTurnsTheCleartextVerifierOff() public {
        _fhevmPrivate.setForceProductionPath(true);

        assertFalse(_fhevmPrivate.useCleartextVerifier(), "useCleartextVerifier() with the forced path");
    }

    // M-214 — API spec: §12.1 `setForceProductionPath` (wins over `FHEVM_FORCE_FORK_STACK`), §11
    // This test does not set the variable itself: a `vm.setEnv` reaches every suite forge runs in parallel
    // (conventions.md) and forge cannot unset it. Run it with the variable set:
    //   FHEVM_FORCE_FORK_STACK=true forge test --match-path test/spec/ApiContractPrivateHooks.t.sol
    function testSetForceProductionPathFalseWinsOverTheForceForkStackVariable() public {
        if (bytes(vm.envOr("FHEVM_FORCE_FORK_STACK", string(""))).length == 0) {
            vm.skip(true, "FHEVM_FORCE_FORK_STACK is not set in this run (set it to true to run this test)");
            return;
        }

        _fhevmPrivate.setForceProductionPath(false);

        assertTrue(_fhevmPrivate.useCleartextVerifier(), "the setter wins over FHEVM_FORCE_FORK_STACK");
    }

    function _computedHandle() internal returns (bytes32) {
        return euint64.unwrap(_computeSum(_deployDapp(), 3, 4));
    }
}
