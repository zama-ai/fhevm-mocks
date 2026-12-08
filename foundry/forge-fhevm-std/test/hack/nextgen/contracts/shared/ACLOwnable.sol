// SPDX-License-Identifier: BSD-3-Clause-Clear
// COPIED VERBATIM from zama-ai/fhevm main @ 82b5925e3 (2026-12-07), host-contracts/contracts/shared/ACLOwnable.sol
// Test fixture only (test/hack): the next-generation KMSVerifier that reads LibHack's writes. Do not edit.
pragma solidity ^0.8.24;

import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {aclAdd} from "../../addresses/FHEVMHostAddresses.sol";

/**
 * @title ACLOwnable
 * @dev Ensures that a contract is owned by the Host/ACL owner, defined as the owner of the
 * ACL contract
 */
abstract contract ACLOwnable {
    /**
     * @notice Error emitted when an address is not the owner of the ACL contract, i.e not Host contracts owner.
     * @param sender The address that is not the owner.
     */
    error NotHostOwner(address sender);

    /// @dev Check that the sender is the owner of the ACL contract.
    modifier onlyACLOwner() {
        /**
         * @dev We cast to Ownable2StepUpgradeable instead of importing ACL
         * to avoid a circular dependency. Solidity requires that base contracts be defined
         * before derived contracts, which GatewayConfig would violate in this context.
         */
        if (msg.sender != Ownable2StepUpgradeable(aclAdd).owner()) {
            revert NotHostOwner(msg.sender);
        }
        _;
    }
}
