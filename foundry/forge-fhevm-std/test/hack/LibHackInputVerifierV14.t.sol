// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {
    ACL_ADDRESS,
    FHEVM_EXECUTOR_ADDRESS,
    INPUT_VERIFIER_ADDRESS
} from "../../pkg/src/_host/_internal/LocalHostAddresses.sol";
import {
    FHEVMEXECUTOR_UPGRADE_CREATION_CODE,
    FhevmAddressRole,
    LocalHostUpgrade
} from "../../pkg/src/_host/_internal/LocalHostBytecode.sol";
import {LibHostUpgradeCode} from "../../pkg/src/_host/LibHostUpgradeCode.sol";
import {LibForgeFhevmSigners} from "../../pkg/src/_host/LibForgeFhevmSigners.sol";

import {LibHackInputVerifierCases} from "./LibHackInputVerifierCases.sol";

/// THE COPROCESSOR HALF ON v0.14: the in-memory stack, its executor proxy pointed at the production v14
/// `FHEVMExecutor` code (not the cleartext one the stack deploys), so that the input path is a live v14 chain's.
/// The chain's `InputVerifier` before the swap is the stack's, with its four cleartext coprocessors. The cases are
/// in LibHackInputVerifierCases.sol.
contract LibHackInputVerifierV14Test is LibHackInputVerifierCases {
    function setUp() public override {
        super.setUp();
        bytes memory code = FHEVMEXECUTOR_UPGRADE_CREATION_CODE;
        address implementation;
        assembly {
            implementation := create(0, add(code, 0x20), mload(code))
        }
        require(implementation != address(0), "v14 FHEVMExecutor deployment failed");
        vm.store(FHEVM_EXECUTOR_ADDRESS, IMPLEMENTATION_SLOT, bytes32(uint256(uint160(implementation))));
    }

    function _inputVerifier() internal pure override returns (address) {
        return INPUT_VERIFIER_ADDRESS;
    }

    function _executor() internal pure override returns (address) {
        return FHEVM_EXECUTOR_ADDRESS;
    }

    function _acl() internal pure override returns (address) {
        return ACL_ADDRESS;
    }

    function _roles() internal pure override returns (address[10] memory r) {
        for (uint256 i = 0; i < r.length; i++) {
            // forge-lint: disable-next-line(unsafe-typecast)
            r[i] = LocalHostUpgrade.canonicalAddress(FhevmAddressRole(uint8(i)));
        }
    }

    function _chainSignerKey(address signer) internal pure override returns (uint256) {
        return LibForgeFhevmSigners.coprocessorKeyFor(signer);
    }
}
