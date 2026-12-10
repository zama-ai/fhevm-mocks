// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../shared/FHETestFixtures.sol";

/// The slice of Sepolia's deployed `FHETest` (fhevm/sdk/js-sdk/contracts/src/FHETest.sol) this test drives.
interface IFHETest {
    function getEuint32Of(address account) external view returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
}

/**
 * @notice Fork Sepolia, add an encrypted value to one `FHETest` already holds, decrypt the sum.
 *
 *         SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com forge test --match-contract SepoliaFHETestAdd
 */
contract SepoliaFHETestAddTest is TestFhevm {
    /// @dev A deployed `FHETest`, and an address that set a euint32 on it long before any block this test forks at.
    IFHETest internal constant FHE_TEST = IFHETest(FHETestFixtures.SEPOLIA);
    address internal constant SENDER = FHETestFixtures.SENDER;

    bool internal forked;

    function setUp() public override {
        // Opt in, not the URL: `getFhevmChain` always resolves one (an override, `foundry.toml`, this
        // variable, or its default), so the variable's presence is the only signal that a run wants the
        // network. Offline the test skips, per rules.md §7.3.
        if (!ForkBlocks.enabled("sepolia")) return; // opt in: [rpc_endpoints] sepolia, or SEPOLIA_RPC_URL

        // The private endpoint of this run, and the block that the test engine pins: the plain form, with the
        // public API only, is `SepoliaForkInSetUpTest` below, which the guide quotes.
        FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("sepolia"), "sepolia");
        fhevm.createSelectFork(sepolia, ForkBlocks.pinnedOrRecent(sepolia.rpcUrl, "SEPOLIA_FORK_BLOCK"));
        forked = true;
    }

    // [!region addAndDecrypt]
    function test_addToAnExistingValueAndDecrypt() public {
        vm.skip(!forked);

        // 1. The value `FHETest` already holds. Minted before the fork, so nothing can know it...
        euint32 current = FHE_TEST.getEuint32Of(SENDER);
        // 2. ...and the test states what it is worth.
        forkUnknown(current, 1000);

        // 3. Encrypt a new value, as SENDER would through the SDK.
        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(FHE_TEST), SENDER);

        // 4. Add on Sepolia, publicly decryptable.
        vm.prank(SENDER);
        FHE_TEST.addEuint32(input, proof, 337, true);

        // 5. Decrypt the sum.
        assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
    }
    // [!endregion addAndDecrypt]
}

/**
 * @notice The fork of the guide, with the public API only: fork Sepolia in `setUp`, through the RPC URL of the
 *         alias `sepolia`, at the block that the test engine pins, else a recent one.
 */
contract SepoliaForkInSetUpTest is TestFhevm {
    bool internal forked;

    function setUp() public override {
        if (!ForkBlocks.enabled("sepolia")) return; // offline, the test skips
        // The archive endpoint of this run, `SEPOLIA_RPC_URL`, registered under the alias: `[rpc_endpoints]` wins
        // over the variable, and its public endpoint prunes the block that the test engine pins. A registered URL
        // wins over both, so the quoted line below stays the plain form.
        setFhevmChain("sepolia", ForkBlocks.withPrivateRpc(getFhevmChain("sepolia"), "sepolia"));
        // A recent block that the endpoint serves, or the block that the test engine pins.
        uint256 forkBlock = ForkBlocks.pinnedOrRecent(getFhevmChain("sepolia").rpcUrl, "SEPOLIA_FORK_BLOCK");

        // [!region forkSepolia]
        // One line: fork Sepolia at `forkBlock`, and name the FHEVM stack of the fork. The library prepares
        // the stack at the first call to the library; nothing else to set up.
        fhevm.createSelectFork(getFhevmChain("sepolia"), forkBlock);
        // [!endregion forkSepolia]
        forked = true;
    }

    function test_forkInSetUp_pointsTheLibraryAtTheSepoliaStack() public {
        vm.skip(!forked);
        FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");

        assertEq(block.chainid, 11155111, "the fork is Sepolia");
        assertEq(fhevm.protocol().acl, sepolia.acl, "the ACL of the testnet stack");
        assertEq(fhevm.protocol().executor, sepolia.fhevmExecutor);
    }
}
