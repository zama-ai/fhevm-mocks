// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../shared/FHETestFixtures.sol";

/// The slice of the `FHETest` deployed on BNB Smart Chain testnet (test/fheTest/FHETest.sol) this test drives.
interface IFHETest {
    function getEuint32Of(address account) external view returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
}

/**
 * @notice Fork BNB Smart Chain testnet, add an encrypted value to one `FHETest` already holds, decrypt the
 *         sum: `SepoliaFHETestAdd` on the second chain of the testnet stack.
 *
 *         BNB_SMART_CHAIN_TESTNET_RPC_URL=https://bsc-testnet-rpc.publicnode.com forge test --match-contract BnbTestnetFHETestAdd
 */
contract BnbTestnetFHETestAddTest is TestFhevm {
    /// @dev The `FHETest` of fhetest-deployments.json (FHETestFixtures.sol), and an address that set a euint32 on it long before any
    ///      block this test forks at.
    IFHETest internal constant FHE_TEST = IFHETest(FHETestFixtures.BNB_SMART_CHAIN_TESTNET);
    address internal constant SENDER = FHETestFixtures.SENDER;

    bool internal forked;

    function setUp() public override {
        // Opt in: foundry.toml declares no endpoint for this alias, so the test runs only when
        // BNB_SMART_CHAIN_TESTNET_RPC_URL is set, and skips offline.
        if (!ForkBlocks.enabled("bnb_smart_chain_testnet")) return;

        FhevmChain memory bnbTestnet =
            ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "bnb_smart_chain_testnet"), "bnb_smart_chain_testnet");
        // BNB_SMART_CHAIN_TESTNET_FORK_BLOCK pins the block (the test engine sets it from ALL_TESTS.json); unset, a recent block.
        fhevm.createSelectFork(
            bnbTestnet, ForkBlocks.pinnedOrRecent(bnbTestnet.rpcUrl, "BNB_SMART_CHAIN_TESTNET_FORK_BLOCK")
        );
        forked = true;
    }

    function test_addToAnExistingValueAndDecrypt() public {
        vm.skip(!forked);

        // 1. The value `FHETest` already holds. Minted before the fork, so nothing can know it...
        euint32 current = FHE_TEST.getEuint32Of(SENDER);
        // 2. ...and the test states what it is worth.
        forkUnknown(current, 1000);

        // 3. Encrypt a new value, as SENDER would through the SDK.
        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);

        // 4. Add on BNB testnet, publicly decryptable.
        vm.prank(SENDER);
        FHE_TEST.addEuint32(input, proof, 337, true);

        // 5. Decrypt the sum.
        assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
    }
}
