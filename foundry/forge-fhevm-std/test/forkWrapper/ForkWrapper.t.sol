// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../pkg/src/_private/LibForkPath.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {FHETestFixtures} from "../shared/FHETestFixtures.sol";

interface IFHETest {
    function getEuint32Of(address account) external view returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
}

interface IWrapped {
    // forge-lint: disable-next-line(mixed-case-function)
    function IS_WRAPPER() external view returns (bool);
    // forge-lint: disable-next-line(mixed-case-function)
    function IMPLEMENTATION() external view returns (address);
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCULimitAddress() external view returns (address);
}

/// PROPOSAL. A production fork prepared down the NEWER-STACK PATH, forced on these supported
/// chains by the test build (`LibForkPath.pin(..., NEWER)`): the executor and HCULimit run the chain's own
/// implementations behind the fork wrappers; the ACL and the KMS verifier are the chain's, untouched; the
/// InputVerifier is the library's own. The engine takes this path by itself only on a newer protocol.
/// Ported from the Fable 5.2 prototype of the wrapper investigation.
abstract contract ForkWrapperBase is TestFhevm {
    bytes32 private constant ERC1967_IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    bool internal forked;
    FhevmChain internal chain;
    address internal hcuLimit;

    /// @dev The implementations the chain deployed, read on a raw fork before any preparation.
    address internal deployedExecutor;
    address internal deployedHcuLimit;
    address internal deployedAcl;
    address internal deployedInputVerifier;
    address internal deployedKmsVerifier;

    function _fixture() internal pure virtual returns (address);
    function _group() internal pure virtual returns (string memory);
    function _alias() internal pure virtual returns (string memory);
    function _blockVariable() internal pure virtual returns (string memory);

    function _implementationOf(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, ERC1967_IMPLEMENTATION_SLOT))));
    }

    function setUp() public override {
        if (!ForkBlocks.enabled(_alias())) return;
        chain = ForkBlocks.withPrivateRpc(getFhevmChain(_group(), _alias()), _alias());
        uint256 blockNumber = ForkBlocks.pinnedOrRecent(chain.rpcUrl, _blockVariable());

        // A raw fork first, only to read what the chain deployed.
        vm.createSelectFork(chain.rpcUrl, blockNumber);
        hcuLimit = IWrapped(chain.fhevmExecutor).getHCULimitAddress();
        deployedExecutor = _implementationOf(chain.fhevmExecutor);
        deployedHcuLimit = _implementationOf(hcuLimit);
        deployedAcl = _implementationOf(chain.acl);
        deployedInputVerifier = _implementationOf(chain.inputVerifier);
        deployedKmsVerifier = _implementationOf(chain.kmsVerifier);

        // Then the fork the SDK prepares, by wrapping.
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.NEWER);
        fhevm.createSelectFork(chain, blockNumber);
        forked = true;
    }

    // [!region shape]
    function test_theChainsOwnCodeRuns() public {
        vm.skip(!forked);

        // Executor and HCULimit: a wrapper, delegating to exactly what the chain deployed.
        assertTrue(IWrapped(chain.fhevmExecutor).IS_WRAPPER(), "executor is wrapped");
        assertEq(IWrapped(chain.fhevmExecutor).IMPLEMENTATION(), deployedExecutor, "executor delegates to the chain's");
        assertTrue(IWrapped(hcuLimit).IS_WRAPPER(), "HCULimit is wrapped");
        assertEq(IWrapped(hcuLimit).IMPLEMENTATION(), deployedHcuLimit, "HCULimit delegates to the chain's");

        // ACL and KMS verifier: untouched (the KMS signers are written into ProtocolConfig storage, not code).
        assertEq(_implementationOf(chain.acl), deployedAcl, "ACL untouched");
        assertEq(_implementationOf(chain.kmsVerifier), deployedKmsVerifier, "KMSVerifier untouched");
        // InputVerifier: the library's own, holding the library's coprocessor signers (the newer-stack
        // path); the tests below prove inputs go through it.
        assertNotEq(_implementationOf(chain.inputVerifier), deployedInputVerifier, "InputVerifier not swapped");

        // The SDK takes its production path: the verifiers cannot be asked for a cleartext answer.
        assertFalse(_fhevmPrivate.useCleartextVerifier(), "production verifier path");
    }

    // [!endregion shape]

    // [!region flow]
    function test_addToAValueOlderThanTheForkAndDecrypt() public {
        vm.skip(!forked);
        IFHETest fheTest = IFHETest(_fixture());
        address sender = FHETestFixtures.SENDER;

        euint32 current = fheTest.getEuint32Of(sender);
        assertFalse(hasPlaintext(current), "older than the fork: no cleartext");
        forkUnknown(current, 1000);

        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(fheTest), sender);

        resetHCU();
        vm.prank(sender);
        fheTest.addEuint32(input, proof, 337, true);

        euint32 sum = fheTest.getEuint32Of(sender);
        assertEq(plaintextOf(sum), 1337, "plaintextOf");
        assertEq(decryptPublic(sum), 1337, "decryptPublic, checked by the chain's own KMSVerifier");
        assertGt(getHCU(sum), 0, "getHCU, read from the chain's own HCULimit");
        assertGt(lastHCU().transaction, 0, "lastHCU");
    }

    // [!endregion flow]

    /// @dev Preparing a wrapped fork again (here through `useStack`, which marks it unprepared without resetting
    ///      its state) takes the "already cleartext" branch of `_pointAt`, the only path of the package that could
    ///      upgrade a proxy the wrapper sits behind. It must not: the stack is on the current line, so the branch
    ///      returns without upgrading, and the wrappers stay in place.
    function test_preparingAgainUpgradesNothing() public {
        vm.skip(!forked);
        address executorWrapper = _implementationOf(chain.fhevmExecutor);
        address hcuLimitWrapper = _implementationOf(hcuLimit);

        _fhevmPrivate.useStack(chain);

        assertEq(_implementationOf(chain.fhevmExecutor), executorWrapper, "the executor wrapper stays");
        assertEq(_implementationOf(hcuLimit), hcuLimitWrapper, "the HCULimit wrapper stays");
        assertEq(IWrapped(chain.fhevmExecutor).IMPLEMENTATION(), deployedExecutor, "still the chain's executor");
    }

    function test_anUnknownOperandStillRevertsByName() public {
        vm.skip(!forked);
        IFHETest fheTest = IFHETest(_fixture());
        address sender = FHETestFixtures.SENDER;
        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(fheTest), sender);

        // No forkUnknown: the operand older than the fork has no value, and the default policy refuses.
        vm.prank(sender);
        vm.expectRevert();
        fheTest.addEuint32(input, proof, 337, true);
    }

    function test_unknownHandlePolicies() public {
        vm.skip(!forked);
        IFHETest fheTest = IFHETest(_fixture());
        address sender = FHETestFixtures.SENDER;

        forkUnknownDefaultEuint32(5);
        (externalEuint32 input, bytes memory proof) = encryptUint32(337, address(fheTest), sender);
        vm.prank(sender);
        fheTest.addEuint32(input, proof, 337, true);
        assertEq(plaintextOf(fheTest.getEuint32Of(sender)), 342, "fixed policy: 5 + 337");
    }

    function test_snapshotRevertsCleartextsAndReadings() public {
        vm.skip(!forked);
        IFHETest fheTest = IFHETest(_fixture());
        address sender = FHETestFixtures.SENDER;
        forkUnknown(fheTest.getEuint32Of(sender), 1000);

        uint256 snapshot = fhevm.snapshotState();
        (externalEuint32 input, bytes memory proof) = encryptUint32(1, address(fheTest), sender);
        vm.prank(sender);
        fheTest.addEuint32(input, proof, 1, true);
        euint32 sum = fheTest.getEuint32Of(sender);
        assertEq(plaintextOf(sum), 1001);

        fhevm.revertToState(snapshot);
        assertFalse(hasPlaintext(sum), "the cleartext is gone with the state");
        assertEq(getHCU(sum), 0, "and so is its HCU reading");
    }
}

contract MainnetForkWrapperTest is ForkWrapperBase {
    function _fixture() internal pure override returns (address) {
        return FHETestFixtures.MAINNET;
    }

    function _group() internal pure override returns (string memory) {
        return "mainnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "mainnet";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "MAINNET_FORK_BLOCK";
    }
}

contract SepoliaForkWrapperTest is ForkWrapperBase {
    function _fixture() internal pure override returns (address) {
        return FHETestFixtures.SEPOLIA;
    }

    function _group() internal pure override returns (string memory) {
        return "testnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "sepolia";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "SEPOLIA_FORK_BLOCK";
    }
}

contract BnbMainnetForkWrapperTest is ForkWrapperBase {
    function _fixture() internal pure override returns (address) {
        return FHETestFixtures.BNB_SMART_CHAIN;
    }

    function _group() internal pure override returns (string memory) {
        return "mainnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "bnb_smart_chain";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "BNB_SMART_CHAIN_FORK_BLOCK";
    }
}

contract BnbTestnetForkWrapperTest is ForkWrapperBase {
    function _fixture() internal pure override returns (address) {
        return FHETestFixtures.BNB_SMART_CHAIN_TESTNET;
    }

    function _group() internal pure override returns (string memory) {
        return "testnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "bnb_smart_chain_testnet";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "BNB_SMART_CHAIN_TESTNET_FORK_BLOCK";
    }
}
