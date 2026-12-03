// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";

import {FHECounter} from "./FHECounter.sol";

/// `FHECounter`, with a function that makes `_count` public.
contract RevealableFHECounter is FHECounter {
    /// Makes `_count` publicly decryptable: anyone can then read `_count`, and nobody can undo the call.
    function revealCount() external {
        FHE.makePubliclyDecryptable(_count);
    }
}
