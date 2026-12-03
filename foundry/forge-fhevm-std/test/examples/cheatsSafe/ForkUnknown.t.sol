// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../../shared/FHETestFixtures.sol";

/// @notice A contract deployed on Sepolia that stores one public `euint32` per account.
interface IFHETest {
    function getEuint32Of(address account) external view returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
}

/// @notice The examples of the cheats for the values from before a fork: quoted from their regions. Each test forks
///         Sepolia, and is skipped when `SEPOLIA_RPC_URL` is not set.
contract ForkUnknownExample is TestFhevm {
    IFHETest internal constant FHE_TEST = IFHETest(FHETestFixtures.SEPOLIA);

    /// @dev An account that stored an `euint32` in `FHE_TEST` long before the fork.
    address internal constant SENDER = FHETestFixtures.SENDER;

    FhevmChain internal sepolia;
    uint256 internal blockA;
    bool internal forked;

    function setUp() public override {
        if (!ForkBlocks.enabled("sepolia")) return;
        sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        blockA = ForkBlocks.recent(sepolia.rpcUrl);
        forked = true;
    }

    function decryptPublicExternally(euint32 value) external returns (uint32) {
        return decryptPublic(value);
    }

    // [!region forkUnknown]
    function test_stateTheValueOfAHandleFromBeforeTheFork() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);

        // Sepolia computed this value before the fork: the test does not know the value, and states it.
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);
        forkUnknown(inherited, 1000);
        assertEq(decryptPublic(inherited), 1000);

        // A value that the fork computes from the stated value is known too.
        (externalEuint32 five, bytes memory proof) = encryptUint32(5, address(FHE_TEST), SENDER);
        vm.prank(SENDER);
        FHE_TEST.addEuint32(five, proof, 5, true);
        assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1005);
    }

    // [!endregion forkUnknown]

    // [!region resetForkUnknown]
    function test_takeAStatedValueBack() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

        forkUnknown(inherited, 1000);
        assertEq(decryptPublic(inherited), 1000);

        resetForkUnknown(inherited);
        // With no policy, the handle is unknown again: a read reverts.
        vm.expectRevert();
        this.decryptPublicExternally(inherited);
    }

    // [!endregion resetForkUnknown]

    // [!region typeDefaults]
    function test_setADefaultValueForEachType() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);

        // Every unknown handle of a type reads as the default of that type.
        forkUnknownDefaultEbool(true);
        forkUnknownDefaultEuint8(8);
        forkUnknownDefaultEuint16(16);
        forkUnknownDefaultEuint32(32);
        forkUnknownDefaultEuint64(64);
        forkUnknownDefaultEuint128(128);
        forkUnknownDefaultEuint256(256);
        forkUnknownDefaultEaddress(SENDER);

        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);
        assertEq(decryptPublic(inherited), 32);

        // A stated value comes before the default.
        forkUnknown(inherited, 1000);
        assertEq(decryptPublic(inherited), 1000);
    }

    // [!endregion typeDefaults]

    // [!region forkUnknownDeterministic]
    function test_deriveEachUnknownValueFromItsHandle() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

        forkUnknownDeterministic();

        // The value comes from the handle: the same handle reads the same value each time.
        uint32 derived = decryptPublic(inherited);
        assertEq(decryptPublic(inherited), derived);
    }

    // [!endregion forkUnknownDeterministic]

    // [!region refuseEachType]
    function test_goBackToRefusingTypeByType() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

        forkUnknownDeterministic();
        decryptPublic(inherited); // read with the policy of `euint32`

        // Each cheat clears the policy of one type.
        forkUnknownRefuseEbool();
        forkUnknownRefuseEuint8();
        forkUnknownRefuseEuint16();
        forkUnknownRefuseEuint32();
        forkUnknownRefuseEuint64();
        forkUnknownRefuseEuint128();
        forkUnknownRefuseEuint256();
        forkUnknownRefuseEaddress();

        vm.expectRevert();
        this.decryptPublicExternally(inherited);
    }

    // [!endregion refuseEachType]

    // [!region forkUnknownRefuse]
    function test_goBackToRefusingForEveryType() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

        forkUnknownDefaultEuint32(777);
        forkUnknown(inherited, 1000);

        forkUnknownRefuse();

        // The policies are cleared, not the stated values: `inherited` still reads 1000.
        assertEq(decryptPublic(inherited), 1000);

        resetForkUnknown(inherited);
        vm.expectRevert();
        this.decryptPublicExternally(inherited);
    }

    // [!endregion forkUnknownRefuse]

    // [!region policyStoresNothing]
    function test_hasPlaintextIgnoresTheForkUnknownPolicy() public {
        vm.skip(!forked);
        fhevm.createSelectFork(sepolia, blockA);
        euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

        // Every unknown `euint32` handle reads as 32.
        forkUnknownDefaultEuint32(32);

        // A read returns the value of the policy.
        assertEq(plaintextOf(inherited), 32);

        // The store holds no value for `inherited`: `hasPlaintext` and `tryPlaintextOf` answer false.
        assertFalse(hasPlaintext(inherited));
        (bool exists,) = tryPlaintextOf(inherited);
        assertFalse(exists);
    }

    // [!endregion policyStoresNothing]
}
