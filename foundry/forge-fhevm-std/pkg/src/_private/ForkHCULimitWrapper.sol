// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {FORGE_VM_ADDRESS} from "../_host/IForgeVm.sol";

interface IOwnedACL {
    function owner() external view returns (address);
}

/**
 * @title ForkHCULimitWrapper
 * @notice The HCULimit of a forked chain, run as the chain deployed it, with the HCU readings that
 *         `CleartextForgeHCULimit` keeps today copied to storage on the side.
 *
 * @dev WHERE IT SITS. Behind the chain's own HCULimit proxy, like `ForkExecutorWrapper` behind the
 *      executor: every call is DELEGATECALLed to the implementation the chain deployed. HCU caps, prices and
 *      settings are therefore the chain's own.
 *
 * @dev WHAT IT ADDS: the same forge API as `CleartextForgeHCULimit`, so the SDK's HCU cheats and the
 *      arithmetic's "minted here" question work unchanged: `hcuOf`, `wasMintedHere`, `lastTransactionHCU`,
 *      `maxHandleHCU`, `resetHCUReadings`.
 *
 * @dev HOW IT READS THE HCU, WITHOUT KNOWING ONE `checkHCUFor*` SIGNATURE. After each call the executor
 *      makes, it reads the deployed code's TRANSIENT storage: upstream's `HCULimit` keeps each handle's HCU at
 *      `tload(handle)` and the running transaction total at `tload(0)`. Every calldata word whose transient
 *      reading is non-zero is a handle this stack metered. THIS IS A DEPENDENCY ON UPSTREAM'S TRANSIENT
 *      LAYOUT, not on its ABI: if a newer `HCULimit` moves those slots, every reading answers zero and
 *      `wasMintedHere` answers false. The fork-time self-check catches it once per fork (`LibHackCheck`, check 3,
 *      `CheckNoHcuReading`).
 *
 * @dev PERSISTENT COPY, as in `CleartextForgeHCULimit`. The deployed code's readings are transient: they end
 *      with the transaction that took them, and forge has no `vm.load` for transient storage, so the SDK could
 *      not read them. The copy is ordinary storage, readable after the transaction, and it reverts in lockstep
 *      with the `CleartextDB`. On a revert, forge restores transient storage to its value at the snapshot; it
 *      does not wipe it (forge 1.5.1, pinned by `test/internal/ForgeTransientRevert.t.sol`).
 *      `CleartextForgeHCULimit`'s own comment, which says the opposite, predates that measurement. The copy
 *      lives in an ERC-7201 namespace of its own, clear of the deployed code's storage.
 *
 * @dev FORGE-FHEVM-STD ONLY, in `_private/`, and a PROPOSAL, as `ForkExecutorWrapper`.
 */
contract ForkHCULimitWrapper {
    Vm private constant VM = Vm(FORGE_VM_ADDRESS);

    bytes32 private constant ERC1967_IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @notice The implementation the chain deployed, which every call is delegated to.
    address public immutable IMPLEMENTATION;

    /// @dev Only the executor's calls are metered; the ACL names the owner who may reset the readings.
    address private immutable EXECUTOR;
    address private immutable ACL;

    bool public constant IS_CLEARTEXT = true;
    bool public constant IS_FORGE = true;
    bool public constant IS_WRAPPER = true;

    /// @notice Raised by `resetHCUReadings` for a caller other than the ACL owner, as upstream's `onlyACLOwner`.
    error NotHostOwner(address sender);

    /// @custom:storage-location erc7201:fhevm.storage.ForkHCULimitWrapper
    struct Readings {
        uint256 lastTransactionHcu;
        uint256 maxHandleHcu;
        mapping(bytes32 handle => uint256 hcu) hcuOf;
    }

    /// @dev keccak256(abi.encode(uint256(keccak256("fhevm.storage.ForkHCULimitWrapper")) - 1)) & ~0xff
    bytes32 private constant READINGS_LOCATION = 0xa3c1e1dbf500adb68804397f1427167f80982c0fb9164b1c7851ec2abe730200;

    /// @dev Transient: whether this transaction has already metered an operation (same role as in
    ///      `CleartextForgeHCULimit`). A hashed slot, clear of upstream's handle-keyed readings and slot 0.
    uint256 private constant METERED_THIS_TX_SLOT =
        uint256(keccak256("fhevm.cleartext.forge.hculimit-wrapper.metered-this-tx"));

    constructor(address implementation, address executor, address acl) {
        IMPLEMENTATION = implementation;
        EXECUTOR = executor;
        ACL = acl;
    }

    function _readings() private pure returns (Readings storage $) {
        assembly {
            $.slot := READINGS_LOCATION
        }
    }

    // forge-lint: disable-next-line(mixed-case-function)
    function proxiableUUID() external pure returns (bytes32) {
        return ERC1967_IMPLEMENTATION_SLOT;
    }

    // -- The forge API of `CleartextForgeHCULimit` -----------------------------------------------------

    // forge-lint: disable-next-line(mixed-case-function)
    function lastTransactionHCU() external view returns (uint256) {
        return _readings().lastTransactionHcu;
    }

    // forge-lint: disable-next-line(mixed-case-function)
    function maxHandleHCU() external view returns (uint256) {
        return _readings().maxHandleHcu;
    }

    function hcuOf(bytes32 handle) external view returns (uint256) {
        return _readings().hcuOf[handle];
    }

    function wasMintedHere(bytes32 handle) external view returns (bool) {
        return _readings().hcuOf[handle] != 0;
    }

    /// @notice Zeroes both readings and reopens the transaction cap, as `CleartextForgeHCULimit` does.
    ///         The record of minted handles is untouched.
    // forge-lint: disable-next-line(mixed-case-function)
    function resetHCUReadings() external {
        if (msg.sender != IOwnedACL(ACL).owner()) revert NotHostOwner(msg.sender);
        VM.pauseGasMetering();
        {
            uint256 flag = METERED_THIS_TX_SLOT;
            assembly {
                tstore(0, 0)
                tstore(flag, 0)
            }
            Readings storage $ = _readings();
            $.lastTransactionHcu = 0;
            $.maxHandleHcu = 0;
        }
        VM.resumeGasMetering();
    }

    // -- The second hop --------------------------------------------------------------------------------

    /// @notice Every call runs the deployed code; a call from the executor is then metered on the side.
    fallback() external {
        address implementation = IMPLEMENTATION;
        bytes memory answer;
        assembly {
            let p := mload(0x40)
            calldatacopy(p, 0, calldatasize())
            let ok := delegatecall(gas(), implementation, p, calldatasize(), 0, 0)
            let size := returndatasize()
            if iszero(ok) {
                returndatacopy(p, 0, size)
                revert(p, size)
            }
            answer := p
            mstore(answer, size)
            returndatacopy(add(answer, 0x20), 0, size)
            mstore(0x40, add(add(answer, 0x20), and(add(size, 0x1f), not(0x1f))))
        }
        if (msg.sender == EXECUTOR) _copyReadings();
        assembly {
            return(add(answer, 0x20), mload(answer))
        }
    }

    /// @dev Copies what the deployed code just metered into the persistent readings.
    function _copyReadings() private {
        VM.pauseGasMetering();
        {
            Readings storage $ = _readings();
            uint256 flag = METERED_THIS_TX_SLOT;
            bool alreadyMetered;
            uint256 transactionTotal;
            assembly {
                alreadyMetered := tload(flag)
                transactionTotal := tload(0)
            }
            if (!alreadyMetered) {
                assembly {
                    tstore(flag, 1)
                }
                $.maxHandleHcu = 0;
            }
            $.lastTransactionHcu = transactionTotal;

            // Every calldata word after the selector is a candidate handle; a non-zero transient reading
            // says this stack metered it.
            uint256 length = msg.data.length;
            for (uint256 offset = 4; offset + 32 <= length; offset += 32) {
                bytes32 word;
                uint256 hcu;
                assembly {
                    word := calldataload(offset)
                    if word { hcu := tload(word) }
                }
                if (hcu != 0) {
                    $.hcuOf[word] = hcu;
                    if (hcu > $.maxHandleHcu) $.maxHandleHcu = hcu;
                }
            }
        }
        VM.resumeGasMetering();
    }
}
