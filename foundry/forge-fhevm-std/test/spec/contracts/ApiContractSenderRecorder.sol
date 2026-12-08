// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

/// Records `msg.sender` of the last call. Makes no FHE call: the tests of API spec §2 (prank consumption) need
/// only the sender.
contract ApiContractSenderRecorder {
    address public lastSender;

    function recordHandle(externalEuint64) external {
        lastSender = msg.sender;
    }

    function record(externalEuint64, bytes calldata) external {
        lastSender = msg.sender;
    }

    function touch() external {
        lastSender = msg.sender;
    }
}
