// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {FORGE_VM_ADDRESS} from "../_host/IForgeVm.sol";
import {LibHostUpgradeCode} from "../_host/LibHostUpgradeCode.sol";
import {FhevmAddressRole, FhevmHostContracts} from "../_host/_internal/LocalHostBytecode.sol";
import {IACL} from "../_host/_internal/interfaces/IACL.sol";
import {IInputVerifier} from "../_host/_internal/interfaces/IInputVerifier.sol";
import {LocalHostBootstrap} from "../_host/_internal/LocalHostBootstrap.sol";

/**
 * @title LibHack
 * @notice The signers of a forked chain, replaced by the library's: the KMS signers and the two decryption
 *         thresholds of a `ProtocolConfig`, by writing its storage slots directly (`setKmsSigners`, no call), and
 *         the coprocessor signers, by swapping the v14 `InputVerifier` into the chain's proxy (`swapInputVerifier`).
 *
 * @dev WHY STORAGE. `KMSVerifier` keeps no signers: every read goes to `ProtocolConfig`. On the next generation,
 *      a new KMS context is confirmed by EIP-712 signatures of the chain's own KMS nodes, whose keys nobody here
 *      holds, so the library cannot register its signers by calls. It writes them into the chain's current
 *      context instead.
 *
 * @dev THE LAYOUT. `ProtocolConfigStorage`, ERC-7201 namespace `fhevm.storage.ProtocolConfig`, is the same in v14
 *      (`ProtocolConfig.sol`) and in the next generation (`ProtocolConfigBase.sol`, zama-ai/fhevm main 82b5925e3):
 *      24 fields in the same order. LibHack uses fields 1, 3, 5, 6, 7, 10, 11 and 14.
 *
 * @dev THE CONTEXT STAYS THE CHAIN'S. No context or epoch is created: the signers of the latest active context
 *      `c` are replaced in place, so `getCurrentKmsContextId()` still answers `c`, and a decryption proof built
 *      for `c` is checked against the new signers. The node records (fields 1 and 4) keep the chain's committee,
 *      and the KMS generation and MPC thresholds are not touched: the decryption path reads none of them.
 *
 * @dev REFUSED BY NAME, BEFORE ANY WRITE. A request that the contract itself would refuse (no signer, a null or
 *      duplicate signer, more than 255, a threshold of 0 or above the count), and a chain state that does not
 *      look like the layout above: a context that is not Active, has no node, is destroyed, or whose signer list
 *      or threshold is out of range. After the writes, every slot written is read back.
 *
 * @dev THE COPROCESSOR SIGNERS: A SWAP. On the next generation the coprocessor signers may live outside
 *      `InputVerifier`, so the chain's `InputVerifier` proxy is pointed at the production v14 `InputVerifier`, which
 *      keeps its signers in its own namespace, with the chain's addresses patched in. Its storage stays the
 *      chain's: the EIP-712 domain, and the initialized version, which blocks the v14 code's `reinitializeV2`. The
 *      v14 code is the swap code in every release (owner, 2026-12-07).
 *
 * @dev FORGE-FHEVM-STD ONLY, in `_private/`.
 */
library LibHack {
    Vm private constant VM = Vm(FORGE_VM_ADDRESS);

    /// @dev keccak256(abi.encode(uint256(keccak256("fhevm.storage.ProtocolConfig")) - 1)) & ~bytes32(uint256(0xff))
    uint256 private constant BASE = 0x80f3585af86806c5774303b06c1ee640aa83b6ef3e45df49bb26c8524500c200;

    uint256 private constant F_NODES = 1; // mapping(uint256 => KmsNode[]) kmsNodesForContext
    uint256 private constant F_IS_SIGNER = 3; // mapping(uint256 => mapping(address => bool)) isKmsSignerForContext
    uint256 private constant F_SIGNERS = 5; // mapping(uint256 => address[]) kmsSignerAddressesForContext
    uint256 private constant F_PUBLIC_THRESHOLD = 6; // mapping(uint256 => uint256) publicDecryptionThresholdForContext
    uint256 private constant F_USER_THRESHOLD = 7; // mapping(uint256 => uint256) userDecryptionThresholdForContext
    uint256 private constant F_DESTROYED = 10; // mapping(uint256 => bool) destroyedContexts (deprecated on main)
    uint256 private constant F_LATEST_ACTIVE = 11; // uint256 latestActiveKmsContextId
    uint256 private constant F_CONTEXT_STATE = 14; // mapping(uint256 => ContextState) contextState

    /// @dev `ContextState.Active`, the fourth member of `enum ContextState {None, Pending, Created, Active}`.
    uint256 private constant ACTIVE = 3;

    /// @dev A decryption proof counts its signatures in one byte (`uint8(decryptionProof[0])`).
    uint256 private constant MAX_SIGNERS = type(uint8).max;

    /// @dev ERC-1967 implementation slot.
    bytes32 private constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    error HackNoCode(address target);
    error HackSwapDeploymentFailed();
    error HackEmptySigners();
    error HackTooManySigners(uint256 count);
    error HackNullSigner(uint256 index);
    error HackDuplicateSigner(address signer);
    error HackRequestedThresholdOutOfRange(string name, uint256 threshold, uint256 signerCount);
    error HackKmsContextNotActive(uint256 contextId, uint256 state);
    error HackKmsContextHasNoNodes(uint256 contextId);
    error HackKmsContextDestroyed(uint256 contextId);
    error HackKmsSignerListOutOfRange(uint256 contextId, uint256 length);
    error HackKmsSignerNotFlagged(uint256 contextId, address signer);
    error HackKmsThresholdOutOfRange(uint256 contextId, uint256 threshold, uint256 signerCount);
    error HackSlotReadBackMismatch(bytes32 slot, bytes32 expected, bytes32 actual);

    /**
     * @notice Both halves, with the signers this package holds keys for: the KMS nodes and the coprocessors that
     *         `LocalHostBootstrap` lists, each at its full count as threshold. After it, the library's own
     *         encrypt and decryption paths sign what the chain checks. `LibHackCheck.run` proves it.
     * @return contextId The KMS context written (see `setKmsSigners`).
     * @return implementation The swapped-in `InputVerifier` code (see `swapInputVerifier`).
     */
    function useLibrarySigners(address protocolConfig, address inputVerifier, address[10] memory roles)
        internal
        returns (uint256 contextId, address implementation)
    {
        contextId = setKmsSigners(
            protocolConfig,
            LocalHostBootstrap.kmsSigners(),
            LocalHostBootstrap.KMS_NODE_COUNT,
            LocalHostBootstrap.KMS_NODE_COUNT
        );
        implementation = swapInputVerifier(
            inputVerifier, roles, LocalHostBootstrap.coprocessorSigners(), LocalHostBootstrap.COPROCESSOR_THRESHOLD
        );
    }

    /**
     * @notice Replaces the KMS signers of the latest active context of `protocolConfig`, and its public and user
     *         decryption thresholds.
     * @return contextId The context written: the chain's latest active one, unchanged.
     */
    function setKmsSigners(
        address protocolConfig,
        address[] memory signers,
        uint256 publicDecryptionThreshold,
        uint256 userDecryptionThreshold
    ) internal returns (uint256 contextId) {
        if (protocolConfig.code.length == 0) revert HackNoCode(protocolConfig);
        _requireValidRequest(signers, publicDecryptionThreshold, userDecryptionThreshold);

        contextId = uint256(VM.load(protocolConfig, bytes32(BASE + F_LATEST_ACTIVE)));
        address[] memory old = _requireKnownChainState(protocolConfig, contextId);

        _write(protocolConfig, contextId, old, signers, publicDecryptionThreshold, userDecryptionThreshold);
        _readBack(protocolConfig, contextId, old, signers, publicDecryptionThreshold, userDecryptionThreshold);
    }

    /**
     * @notice Points the `InputVerifier` proxy `inputVerifier` at the production v14 `InputVerifier`, patched to
     *         the chain's addresses `roles`, then gives it the coprocessor `signers` and `threshold`.
     * @dev The proxy's implementation slot is written (`vm.store`), so neither the chain's `upgradeToAndCall` nor an
     *      initializer runs; it is read back. The signers are set by the swapped code's own `defineNewContext`,
     *      called as the ACL owner, which refuses an empty or invalid set by its own errors. Proves nothing about
     *      the executor: a test of the swap goes through the chain's `FHEVMExecutor.verifyInput` (no false pass).
     * @param roles One address per `FhevmAddressRole`; the patcher refuses by name a role the code needs and
     *        that is zero.
     * @return implementation The swapped-in code.
     */
    function swapInputVerifier(
        address inputVerifier,
        address[10] memory roles,
        address[] memory signers,
        uint256 threshold
    ) internal returns (address implementation) {
        if (inputVerifier.code.length == 0) revert HackNoCode(inputVerifier);
        address acl = roles[uint8(FhevmAddressRole.ACL)];
        if (acl.code.length == 0) revert HackNoCode(acl);

        bytes memory code = LibHostUpgradeCode.creationCodeFor(FhevmHostContracts.InputVerifier, roles);
        assembly {
            implementation := create(0, add(code, 0x20), mload(code))
        }
        if (implementation == address(0)) revert HackSwapDeploymentFailed();

        bytes32 slotValue = bytes32(uint256(uint160(implementation)));
        VM.store(inputVerifier, IMPLEMENTATION_SLOT, slotValue);
        _expect(inputVerifier, IMPLEMENTATION_SLOT, slotValue);

        VM.prank(IACL(acl).owner());
        IInputVerifier(inputVerifier).defineNewContext(signers, threshold);
    }

    // -- Checks, before any write ------------------------------------------------------------------------------

    function _requireValidRequest(address[] memory signers, uint256 publicThreshold, uint256 userThreshold)
        private
        pure
    {
        uint256 n = signers.length;
        if (n == 0) revert HackEmptySigners();
        if (n > MAX_SIGNERS) revert HackTooManySigners(n);
        for (uint256 i = 0; i < n; i++) {
            if (signers[i] == address(0)) revert HackNullSigner(i);
            for (uint256 j = 0; j < i; j++) {
                if (signers[j] == signers[i]) revert HackDuplicateSigner(signers[i]);
            }
        }
        if (publicThreshold == 0 || publicThreshold > n) {
            revert HackRequestedThresholdOutOfRange("publicDecryption", publicThreshold, n);
        }
        if (userThreshold == 0 || userThreshold > n) {
            revert HackRequestedThresholdOutOfRange("userDecryption", userThreshold, n);
        }
    }

    /// @dev The chain's context must look like the layout this library knows. Returns its signer list.
    function _requireKnownChainState(address pc, uint256 c) private view returns (address[] memory old) {
        uint256 state = uint256(VM.load(pc, _mapSlot(c, F_CONTEXT_STATE)));
        if (state != ACTIVE) revert HackKmsContextNotActive(c, state);
        if (uint256(VM.load(pc, _mapSlot(c, F_NODES))) == 0) revert HackKmsContextHasNoNodes(c);
        if (uint256(VM.load(pc, _mapSlot(c, F_DESTROYED))) != 0) revert HackKmsContextDestroyed(c);

        bytes32 lengthSlot = _mapSlot(c, F_SIGNERS);
        uint256 n = uint256(VM.load(pc, lengthSlot));
        if (n == 0 || n > MAX_SIGNERS) revert HackKmsSignerListOutOfRange(c, n);

        old = new address[](n);
        for (uint256 j = 0; j < n; j++) {
            old[j] = address(uint160(uint256(VM.load(pc, _entrySlot(lengthSlot, j)))));
            if (uint256(VM.load(pc, _isSignerSlot(c, old[j]))) != 1) revert HackKmsSignerNotFlagged(c, old[j]);
        }

        uint256 threshold = uint256(VM.load(pc, _mapSlot(c, F_PUBLIC_THRESHOLD)));
        if (threshold == 0 || threshold > n) revert HackKmsThresholdOutOfRange(c, threshold, n);
    }

    // -- Writes ---------------------------------------------------------------------------------------------------

    function _write(
        address pc,
        uint256 c,
        address[] memory old,
        address[] memory signers,
        uint256 publicThreshold,
        uint256 userThreshold
    ) private {
        for (uint256 j = 0; j < old.length; j++) {
            VM.store(pc, _isSignerSlot(c, old[j]), bytes32(0));
        }

        bytes32 lengthSlot = _mapSlot(c, F_SIGNERS);
        VM.store(pc, lengthSlot, bytes32(signers.length));
        for (uint256 j = 0; j < signers.length; j++) {
            VM.store(pc, _entrySlot(lengthSlot, j), bytes32(uint256(uint160(signers[j]))));
            VM.store(pc, _isSignerSlot(c, signers[j]), bytes32(uint256(1)));
        }
        // An old list longer than the new one leaves entries behind the new length: zero them, as a pop would.
        for (uint256 j = signers.length; j < old.length; j++) {
            VM.store(pc, _entrySlot(lengthSlot, j), bytes32(0));
        }

        VM.store(pc, _mapSlot(c, F_PUBLIC_THRESHOLD), bytes32(publicThreshold));
        VM.store(pc, _mapSlot(c, F_USER_THRESHOLD), bytes32(userThreshold));
    }

    // -- Read-back ----------------------------------------------------------------------------------------------

    function _readBack(
        address pc,
        uint256 c,
        address[] memory old,
        address[] memory signers,
        uint256 publicThreshold,
        uint256 userThreshold
    ) private view {
        bytes32 lengthSlot = _mapSlot(c, F_SIGNERS);
        _expect(pc, lengthSlot, bytes32(signers.length));
        for (uint256 j = 0; j < signers.length; j++) {
            _expect(pc, _entrySlot(lengthSlot, j), bytes32(uint256(uint160(signers[j]))));
            _expect(pc, _isSignerSlot(c, signers[j]), bytes32(uint256(1)));
        }
        for (uint256 j = signers.length; j < old.length; j++) {
            _expect(pc, _entrySlot(lengthSlot, j), bytes32(0));
        }
        for (uint256 j = 0; j < old.length; j++) {
            if (!_contains(signers, old[j])) _expect(pc, _isSignerSlot(c, old[j]), bytes32(0));
        }
        _expect(pc, _mapSlot(c, F_PUBLIC_THRESHOLD), bytes32(publicThreshold));
        _expect(pc, _mapSlot(c, F_USER_THRESHOLD), bytes32(userThreshold));
    }

    function _expect(address pc, bytes32 slot, bytes32 expected) private view {
        bytes32 actual = VM.load(pc, slot);
        if (actual != expected) revert HackSlotReadBackMismatch(slot, expected, actual);
    }

    function _contains(address[] memory list, address account) private pure returns (bool) {
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == account) return true;
        }
        return false;
    }

    // -- Slots ----------------------------------------------------------------------------------------------------

    /// @dev Entry `c` of a `mapping(uint256 => T)` at field `field`.
    function _mapSlot(uint256 c, uint256 field) private pure returns (bytes32) {
        // forge-lint: disable-next-line(asm-keccak256)
        return keccak256(abi.encode(c, BASE + field));
    }

    /// @dev Entry `[c][signer]` of `isKmsSignerForContext`.
    function _isSignerSlot(uint256 c, address signer) private pure returns (bytes32) {
        // forge-lint: disable-next-line(asm-keccak256)
        return keccak256(abi.encode(signer, _mapSlot(c, F_IS_SIGNER)));
    }

    /// @dev Element `j` of the dynamic array whose length is at `lengthSlot`: one `address` per slot.
    function _entrySlot(bytes32 lengthSlot, uint256 j) private pure returns (bytes32) {
        return bytes32(uint256(keccak256(abi.encode(lengthSlot))) + j);
    }
}
