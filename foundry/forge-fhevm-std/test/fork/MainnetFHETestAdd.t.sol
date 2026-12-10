// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../shared/FHETestFixtures.sol";

/// The slice of the `FHETest` deployed on Ethereum mainnet (test/fheTest/FHETest.sol) this test drives.
interface IFHETest {
    function getEuint32Of(address account) external view returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
}

/**
 * @notice Fork Ethereum mainnet, add an encrypted value to one `FHETest` already holds, decrypt the sum:
 *         `SepoliaFHETestAdd` on the mainnet stack.
 *
 *          MAINNET_RPC_URL=https://ethereum-rpc.publicnode.com forge test --match-contract '^MainnetFHETestAddTest$'
 */
contract MainnetFHETestAddTest is TestFhevm {
    /// @dev The `FHETest` of fhetest-deployments.json (FHETestFixtures.sol), and the address that set a euint32 on it.
    IFHETest internal constant FHE_TEST = IFHETest(FHETestFixtures.MAINNET);
    address internal constant SENDER = FHETestFixtures.SENDER;

    bool internal forked;

    function setUp() public override {
        // foundry.toml declares an endpoint for `mainnet`, so only FHEVM_SKIP_RPC_TESTS skips this test.
        if (!ForkBlocks.enabled("mainnet")) return;

        FhevmChain memory mainnet = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "mainnet"), "mainnet");
        // MAINNET_FORK_BLOCK pins the block (the test engine sets it from ALL_TESTS.json); unset, a recent block.
        fhevm.createSelectFork(mainnet, ForkBlocks.pinnedOrRecent(mainnet.rpcUrl, "MAINNET_FORK_BLOCK"));
        forked = true;
    }

    function test_addToAnExistingValueAndDecrypt() public {
        vm.skip(!forked);
        assertEq(block.chainid, 1);

        // 1. The value `FHETest` already holds. Minted before the fork, so nothing can know it...
        euint32 current = FHE_TEST.getEuint32Of(SENDER);
        // 2. ...and the test states what it is worth.
        forkUnknown(current, 1000);

        // 3. Encrypt a new value, as SENDER would through the SDK.
        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);

        // 4. Add on Ethereum mainnet, publicly decryptable.
        vm.prank(SENDER);
        FHE_TEST.addEuint32(input, proof, 337, true);

        // 5. Decrypt the sum.
        assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
    }
}
