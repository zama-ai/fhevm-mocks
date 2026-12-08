// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {NextGenStack} from "./nextgen/NextGenStack.sol";

import {LibHackCases} from "./LibHackCases.sol";

/// LIBHACK ON THE NEXT GENERATION: `ProtocolConfigBase` copied from zama-ai/fhevm main (commit 82b5925e3), seeded
/// with an active context of four KMS nodes whose keys nobody here holds, as on a live chain. The cases are in
/// LibHackCases.sol.
contract LibHackNextGenTest is LibHackCases {
    address internal protocolConfig;

    function setUp() public override {
        super.setUp();
        protocolConfig = NextGenStack.deployProtocolConfig();
    }

    function _protocolConfig() internal view override returns (address) {
        return protocolConfig;
    }
}
