// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {PROTOCOL_CONFIG_ADDRESS} from "../../pkg/src/_host/_internal/LocalHostAddresses.sol";

import {LibHackCases} from "./LibHackCases.sol";

/// LIBHACK ON v0.14: the vendored v14 `ProtocolConfig` (v0.2.0) that the in-memory stack deploys, with its
/// seeded context of four KMS signers. The cases are in LibHackCases.sol.
contract LibHackV14Test is LibHackCases {
    function _protocolConfig() internal pure override returns (address) {
        return PROTOCOL_CONFIG_ADDRESS;
    }
}
