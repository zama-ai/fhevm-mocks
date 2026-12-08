// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {NextGenStack} from "./nextgen/NextGenStack.sol";

import {LibHackKmsVerifierCases} from "./LibHackKmsVerifierCases.sol";

/// THE KMS HALF ON THE NEXT GENERATION: `KMSVerifier` copied verbatim from zama-ai/fhevm main (commit 82b5925e3)
/// behind a proxy, reading `ProtocolConfigBase` (same commit) seeded with four KMS nodes whose keys nobody here
/// holds. The cases are in LibHackKmsVerifierCases.sol.
contract LibHackKmsVerifierNextGenTest is LibHackKmsVerifierCases {
    address internal protocolConfig;
    address internal kmsVerifier;

    function setUp() public override {
        super.setUp();
        protocolConfig = NextGenStack.deployProtocolConfig();
        kmsVerifier = NextGenStack.deployKmsVerifier(makeAddr("gateway-decryption"), uint64(block.chainid));
    }

    function _kmsVerifier() internal view override returns (address) {
        return kmsVerifier;
    }

    function _protocolConfig() internal view override returns (address) {
        return protocolConfig;
    }
}
