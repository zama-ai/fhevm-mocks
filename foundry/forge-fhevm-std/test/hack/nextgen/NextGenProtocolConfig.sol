// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ProtocolConfigBase} from "./contracts/ProtocolConfigBase.sol";
import {KmsNode, KmsThresholds} from "./contracts/shared/Structs.sol";

/// THE NEXT-GENERATION `ProtocolConfig` STORAGE, made concrete for the test. `ProtocolConfigBase` (copied from
/// zama-ai/fhevm main) is abstract and its writes are internal; `seed` drives them the way the canonical
/// contract does at the end of a context creation: nodes and thresholds stored, context and epoch activated.
contract NextGenProtocolConfig is ProtocolConfigBase {
    function seed(uint256 contextId, uint256 epochId, KmsNode[] memory nodes, KmsThresholds calldata thresholds)
        external
    {
        ProtocolConfigStorage storage $ = _getProtocolConfigStorage();
        $.currentKmsContextId = contextId;
        $.epochCounter = epochId;
        _storeKmsNodesAndThresholds(contextId, nodes, thresholds);
        _activateKmsContextAndEpoch(contextId, epochId);
    }

    function getVersion() external pure returns (string memory) {
        return "ProtocolConfig v0.3.0";
    }
}
