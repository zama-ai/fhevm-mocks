// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {KMS_VERIFIER_ADDRESS, PROTOCOL_CONFIG_ADDRESS} from "../../pkg/src/_host/_internal/LocalHostAddresses.sol";
import {KMSVERIFIER_UPGRADE_CREATION_CODE} from "../../pkg/src/_host/_internal/LocalHostBytecode.sol";

import {LibHackKmsVerifierCases} from "./LibHackKmsVerifierCases.sol";

/// THE KMS HALF ON v0.14: the in-memory stack's `KMSVerifier` proxy, pointed at the production v14 `KMSVerifier`
/// code (not the cleartext one the stack deploys), reading the vendored v14 `ProtocolConfig`. The proxy keeps its
/// storage, so the EIP-712 domain is the stack's. The cases are in LibHackKmsVerifierCases.sol.
contract LibHackKmsVerifierV14Test is LibHackKmsVerifierCases {
    /// ERC-1967 implementation slot.
    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function setUp() public override {
        super.setUp();
        bytes memory code = KMSVERIFIER_UPGRADE_CREATION_CODE;
        address impl;
        assembly {
            impl := create(0, add(code, 0x20), mload(code))
        }
        require(impl != address(0), "v14 KMSVerifier deployment failed");
        vm.store(KMS_VERIFIER_ADDRESS, IMPLEMENTATION_SLOT, bytes32(uint256(uint160(impl))));
    }

    function _kmsVerifier() internal pure override returns (address) {
        return KMS_VERIFIER_ADDRESS;
    }

    function _protocolConfig() internal pure override returns (address) {
        return PROTOCOL_CONFIG_ADDRESS;
    }
}
