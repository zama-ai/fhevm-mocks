// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {FORGE_VM_ADDRESS} from "../_host/IForgeVm.sol";
import {LibHostUpgradeCode} from "../_host/LibHostUpgradeCode.sol";
import {IUUPSProxy, LibForgeFhevmUpgrade} from "../_host/LibForgeFhevmUpgrade.sol";
import {
    ERC1967_PROXY_CREATION_CODE,
    FhevmAddressRole,
    FhevmHostContracts
} from "../_host/_internal/LocalHostBytecode.sol";
import {IACL} from "../_host/_internal/interfaces/IACL.sol";
import {ICleartextDB} from "../_host/_internal/interfaces/ICleartextDB.sol";
import {ICleartextArithmetic} from "../_host/_internal/interfaces/ICleartextArithmetic.sol";
import {IEmptyUUPSProxy} from "../_host/_internal/interfaces/IEmptyUUPSProxy.sol";
import {ForkExecutorWrapper} from "./ForkExecutorWrapper.sol";
import {ForkHCULimitWrapper} from "./ForkHCULimitWrapper.sol";

/**
 * @title LibForkWrapper
 * @notice Attaches the cleartext layer to a forked production stack WITHOUT replacing its code: the executor
 *         and HCULimit run the chain's own implementations behind thin wrappers that record cleartexts and HCU
 *         readings on the side; the ACL and the two verifiers are not touched at all.
 *
 * @dev WRAP, AS OPPOSED TO SWAP (`swapWithCleartext`, which runs `LibForgeFhevmUpgrade.upgradeToCleartext`).
 *      The swap installs this package's vendored
 *      cleartext implementations, which assumes the chain's storage is laid out as the vendored code expects
 *      and loses whatever the chain's code does differently: on mainnet, the deployed ACL names a
 *      ConfidentialBridge the vendored one does not. Here the code that reads each storage slot is the code
 *      that wrote it.
 *
 * @dev FORGE-FHEVM-STD ONLY. This library and its two wrappers live in `_private/`, hand-written for this
 *      package. Nothing in host-contracts-cleartext -- the code real deployments and real upgrades come from,
 *      and that `_host/` copies byte for byte -- knows them. They use `_host/`'s public building blocks
 *      (`LibHostUpgradeCode`, `LocalHostBytecode`, the generated interfaces) and change none of them.
 *
 * @dev ONE USE: the newer-stack path (`FhevmVm._prepareFutureStack`), which the engine alone chooses (owner,
 *      2026-12-08). The library's signers are installed after this (`LibHack.useLibrarySigners`), then the
 *      fork-time self-check runs. The SDK takes its production path for encryption and decryption, because the
 *      KMS verifier is the chain's. `swapWithCleartext` is the other way, for a supported stack.
 *
 * @dev INSTALLED WITH `vm.store` on the ERC-1967 slot, not through `upgradeToAndCall`: no owner prank and no
 *      dependence on the deployed `_authorizeUpgrade`. The deployed implementations are read from the same slot
 *      first. The `CleartextDB` and `CleartextArithmetic` are created as `upgradeToCleartext` creates them.
 *
 * @dev ONCE PER FORK, like `upgradeToCleartext`: a second call would wrap the wrappers.
 */
library LibForkWrapper {
    Vm private constant VM = Vm(FORGE_VM_ADDRESS);

    /// @dev The ERC-1967 implementation slot of a proxy.
    bytes32 private constant ERC1967_IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @notice Raised if creating a contract of the cleartext store fails.
    /// @param step Which of the three creations failed: 0 the empty implementation, 1 the DB proxy, 2 the
    ///             arithmetic proxy, or the `FhevmHostContracts` value of the implementation behind them.
    error ForkWrapperDeployFailed(uint256 step);

    /**
     * @notice The swap path (`LibForgeFhevmUpgrade.upgradeToCleartext`, the default), then the HCU allowlist
     *         switched off, as the wrap does: on a fork the allowlist is always off, whichever path attaches the
     *         cleartext layer (owner, 2026-12-08). The cleartext `HCULimit` the swap installs keeps the allowlist
     *         and the proxy keeps its storage, so the swap alone leaves a chain's allowlist on.
     * @param addresses One address per `FhevmAddressRole`, the FORK's, as for `upgradeToCleartext`.
     * @return arithmetic The `CleartextArithmetic` proxy the swap created.
     * @return db The `CleartextDB` proxy it writes into.
     */
    function swapWithCleartext(address[10] memory addresses) internal returns (address arithmetic, address db) {
        (arithmetic, db) = LibForgeFhevmUpgrade.upgradeToCleartext(addresses);
        switchHcuAllowlistOff(addresses[uint8(FhevmAddressRole.ACL)], addresses[uint8(FhevmAddressRole.HCULimit)]);
    }

    /**
     * @notice Wraps the executor and HCULimit of the forked stack `addresses` describes: the first step of the
     *         newer-stack path, the one way the engine wraps.
     * @dev NO HCU TRIAL HERE. The fork-time self-check (`LibHackCheck`, check 3) asserts the HCU reading of its own
     *      operation, inside a snapshot that undoes it; a trial here would leave a record, a reading and an ACL
     *      allowance behind.
     * @param addresses One address per `FhevmAddressRole`, the FORK's, as for `upgradeToCleartext`. The two
     *                  cleartext roles are filled in as the store is created.
     * @return arithmetic The `CleartextArithmetic` proxy this call created.
     * @return db The `CleartextDB` proxy it writes into.
     */
    function wrapWithCleartext(address[10] memory addresses) internal returns (address arithmetic, address db) {
        address acl = addresses[uint8(FhevmAddressRole.ACL)];
        address executor = addresses[uint8(FhevmAddressRole.FHEVMExecutor)];
        address hcuLimit = addresses[uint8(FhevmAddressRole.HCULimit)];
        address owner = IACL(acl).owner();

        (arithmetic, db) = _deployCleartextStore(owner, addresses);

        address executorImplementation = _implementationOf(executor);
        address hcuLimitImplementation = _implementationOf(hcuLimit);
        address hcuLimitWrapper = address(new ForkHCULimitWrapper(hcuLimitImplementation, executor, acl));
        address executorWrapper = address(new ForkExecutorWrapper(executorImplementation, arithmetic));

        VM.store(hcuLimit, ERC1967_IMPLEMENTATION_SLOT, bytes32(uint256(uint160(hcuLimitWrapper))));
        VM.store(executor, ERC1967_IMPLEMENTATION_SLOT, bytes32(uint256(uint160(executorWrapper))));

        // The wrappers and the arithmetic call cheatcodes (gas metering); the ACL is the chain's and needs none.
        VM.allowCheatcodes(executor);
        VM.allowCheatcodes(hcuLimit);
        VM.allowCheatcodes(arithmetic);

        switchHcuAllowlistOff(acl, hcuLimit);
    }

    /**
     * @notice Switches the chain's HCU allowlist off on the fork, as the ACL owner.
     * @dev A DEV TOOL COMPUTES WHATEVER THE ALLOWANCE (owner rule, 2026-12-08). With the allowlist on
     *      (`HCULimit` v0.5.0: v0.14.7 and later), every contract the dev's tests deploy is refused
     *      `CallerNotAllowlisted` on its first operation. The allowance belongs to real life: a dev may start
     *      without being allowlisted and be admitted later. The fork is local; the real chain is not touched.
     *
     * @dev NOT A VERSION PROBE. Nothing branches on the answer: a chain whose `HCULimit` has no allowlist
     *      reverts the call, and there is nothing to switch off. A chain that still refuses afterwards is not
     *      hidden: the dev's first operation fails loudly; on the newer-stack path the fork-time self-check
     *      refuses it first, by name. The swap path runs no self-check.
     *
     * @param acl The fork's ACL, whose owner `HCULimit` admits.
     * @param hcuLimit The fork's `HCULimit` proxy.
     */
    function switchHcuAllowlistOff(address acl, address hcuLimit) internal {
        VM.prank(IACL(acl).owner());
        (bool switchedOff,) = hcuLimit.call(abi.encodeWithSignature("setAllowlistActivated(bool)", false));
        // Refused: this chain has no allowlist to switch off. Nothing to do.
        if (!switchedOff) return;
    }

    /**
     * @dev The two contracts no real chain has: `CleartextDB` (the plaintexts) and `CleartextArithmetic`
     *      (computation on them), as `LibForgeFhevmUpgrade.upgradeToCleartext` creates them: empty proxies
     *      first, addresses second, implementations third, because the arithmetic's code names the store and
     *      the HCULimit as compile-time constants, patched for the fork's addresses.
     */
    function _deployCleartextStore(address owner, address[10] memory addresses)
        private
        returns (address arithmetic, address db)
    {
        address emptyImplementation =
            _deploy(0, LibHostUpgradeCode.creationCodeFor(FhevmHostContracts.EmptyUUPSProxy, addresses));
        bytes memory initEmpty = abi.encodeCall(IEmptyUUPSProxy.initialize, ());
        db = _deploy(1, abi.encodePacked(ERC1967_PROXY_CREATION_CODE, abi.encode(emptyImplementation, initEmpty)));
        arithmetic =
            _deploy(2, abi.encodePacked(ERC1967_PROXY_CREATION_CODE, abi.encode(emptyImplementation, initEmpty)));

        addresses[uint8(FhevmAddressRole.CleartextArithmetic)] = arithmetic;
        addresses[uint8(FhevmAddressRole.CleartextDB)] = db;

        _materialize(
            owner,
            db,
            FhevmHostContracts.CleartextDB,
            addresses,
            abi.encodeCall(ICleartextDB.initializeFromEmptyProxy, (arithmetic))
        );
        _materialize(
            owner,
            arithmetic,
            FhevmHostContracts.CleartextForgeArithmetic,
            addresses,
            abi.encodeCall(ICleartextArithmetic.initializeFromEmptyProxy, ())
        );
    }

    /// @dev Deploy `implementation` patched for `addresses`, then point `proxy` at it as the ACL owner.
    function _materialize(
        address owner,
        address proxy,
        FhevmHostContracts implementation,
        address[10] memory addresses,
        bytes memory initData
    ) private {
        address deployed = _deploy(uint8(implementation), LibHostUpgradeCode.creationCodeFor(implementation, addresses));
        VM.prank(owner);
        IUUPSProxy(proxy).upgradeToAndCall(deployed, initData);
    }

    /// @dev `create` returns the zero address on failure rather than reverting, so it is checked.
    function _deploy(uint256 step, bytes memory creationCode) private returns (address deployed) {
        assembly {
            deployed := create(0, add(creationCode, 0x20), mload(creationCode))
        }
        if (deployed == address(0)) revert ForkWrapperDeployFailed(step);
    }

    function _implementationOf(address proxy) private view returns (address) {
        return address(uint160(uint256(VM.load(proxy, ERC1967_IMPLEMENTATION_SLOT))));
    }
}
