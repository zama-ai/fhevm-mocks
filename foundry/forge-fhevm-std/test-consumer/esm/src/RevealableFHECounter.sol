// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";

import {FHECounter} from "./FHECounter.sol";

contract RevealableFHECounter is FHECounter {
    function revealCount() external {
        FHE.makePubliclyDecryptable(_count);
    }
}
