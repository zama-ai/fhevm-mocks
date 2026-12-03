// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";

/// @notice The examples of `cleartextChain`: quoted from their regions. Arbitrum runs no FHEVM protocol. The fork
///         test skips when the run gives no `ARBITRUM_RPC_URL`.
contract CleartextChainExample is TestFhevm {
    bool internal hasArbitrumUrl;

    function setUp() public override {
        super.setUp();
        hasArbitrumUrl = bytes(vm.envOr("ARBITRUM_RPC_URL", string(""))).length != 0;
    }

    // [!region notOk]
    function test_notOk_getFhevmChainKnowsNoArbitrum() public {
        // Not OK: getFhevmChain returns only the chains that run the FHEVM protocol. Arbitrum runs none.
        vm.expectRevert(
            bytes("StdFhevmChains getFhevmChain(string): Chain with alias \"arbitrum\" not found in any FHEVM group.")
        );
        this.getFhevmChainExternally("arbitrum");
    }

    function getFhevmChainExternally(string memory chainAlias) external returns (FhevmChain memory) {
        return getFhevmChain(chainAlias);
    }

    // [!endregion notOk]

    // [!region ok]
    function test_ok_forkArbitrumWithTheCleartextStack() public {
        vm.skip(!hasArbitrumUrl);

        // OK: cleartextChain describes Arbitrum with the addresses of the cleartext stack of the library.
        FhevmChain memory arbitrum = cleartextChain("arbitrum");
        fhevm.createSelectFork(arbitrum);

        // The fork is Arbitrum, and now holds the FHEVM contracts of the cleartext stack.
        assertEq(block.chainid, 42161);
        assertGt(arbitrum.acl.code.length, 0);

        // The test can encrypt on the fork.
        (externalEuint32 five,) = encryptUint32(5, address(this), address(this));
        assertTrue(externalEuint32.unwrap(five) != bytes32(0));
    }

    // [!endregion ok]
}
