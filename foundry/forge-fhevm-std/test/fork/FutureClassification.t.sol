// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LocalHostBootstrap} from "../../pkg/src/_host/_internal/LocalHostBootstrap.sol";
import {LibHackCheck} from "../../pkg/src/_private/LibHackCheck.sol";
import {LibFhevmFail} from "../../pkg/src/_private/LibFhevmFail.sol";
import {LibFhevmVersion} from "../../pkg/src/_private/LibFhevmVersion.sol";
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../pkg/src/_private/LibForkPath.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

interface IVersioned {
    function getVersion() external view returns (string memory);
}

interface IFutureSigners {
    function getKmsSigners() external view returns (address[] memory);
    function getCoprocessorSigners() external view returns (address[] memory);
}

interface IExecutorHcu {
    // The name of the host function: the selector depends on it.
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCULimitAddress() external view returns (address);
}

/// THE FUTURE CLASSIFICATION, RULES 1 AND 2 (owner, 2026-12-08).
///
/// Rule 1: on the canonical chain of a group only `ProtocolConfig` is accepted; on a non-canonical chain (BNB Smart
/// Chain, BNB Smart Chain testnet) `ProtocolConfig` and `ProtocolConfigReplica` are.
/// Rule 2: a version that is NOT_COMPARABLE (unreadable, or a name rule 1 does not accept) always ends in an error,
/// for every host contract the classification reads, `HCULimit` and `KMSGeneration` included.
/// The decision in force: a stack classified future is accepted by default once the hack applies and the fork-time
/// self-check passes, with one warning; a failing check refuses it by name.
///
/// Live forks at a recent block; `getVersion()` is mocked on the chain's own contracts before the library prepares
/// the fork. An accepted case asserts that its mock is the version the fork answers, so a mock that did not apply
/// fails the test instead of passing it.
abstract contract FutureClassificationBase is TestFhevm {
    /// @dev A version of the chain's own executor name, above every ceiling this release vendors.
    string internal constant FUTURE_EXECUTOR = "FHEVMExecutor v9.0.0";
    /// @dev Any seed: the tests compare the values it gives with and without a fork.
    uint256 internal constant SEED = 42;

    bool internal forkable;
    FhevmChain internal chain;
    uint256 internal blockNumber;
    address internal hcuLimit;

    function _group() internal pure virtual returns (string memory);
    function _alias() internal pure virtual returns (string memory);
    function _blockVariable() internal pure virtual returns (string memory);

    function setUp() public override {
        // THIS FILE TESTS THE ENGINE'S OWN DECISION (which stack takes which way, and what a supported stack does
        // not do), so it runs as the engine decides in both runs of `forge-test.sh`: the test build's rehearsal of
        // the newer-stack path would answer a different question.
        LibForkPath.pin(address(_fhevmPrivate), LibForkPath.ENGINE);
        if (!ForkBlocks.enabled(_alias())) return;
        chain = ForkBlocks.withPrivateRpc(getFhevmChain(_group(), _alias()), _alias());
        blockNumber = ForkBlocks.pinnedOrRecent(chain.rpcUrl, _blockVariable());
        // A raw fork, only to read the address of the chain's HCULimit.
        vm.createSelectFork(chain.rpcUrl, blockNumber);
        hcuLimit = IExecutorHcu(chain.fhevmExecutor).getHCULimitAddress();
        forkable = true;
    }

    // -- Rule 2: NOT_COMPARABLE fails loudly -------------------------------------------------------------------

    /// `HCULimit` is not in the five-contract gate: today a renamed one is let through.
    function test_aRenamedHcuLimitFailsLoudly() public {
        vm.skip(!forkable);
        _expectRefusedAfter(hcuLimit, "HCULimitNext v0.5.0", "HCULimit", _hcuFloor(), LibFhevmVersion.hcuLimitCeiling());
    }

    function test_anUnreadableHcuLimitFailsLoudly() public {
        vm.skip(!forkable);
        _expectRefusedAfterRevert(hcuLimit, "HCULimit", _hcuFloor(), LibFhevmVersion.hcuLimitCeiling());
    }

    /// A future stack is accepted by default, yet NOT_COMPARABLE stays final: the executor reads as future, the
    /// `HCULimit` cannot be read, and the fork is refused.
    function test_anUnreadableHcuLimitFailsLoudlyOnAFutureStack() public {
        vm.skip(!forkable);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);
        _expectRefusedAfterRevert(hcuLimit, "HCULimit", _hcuFloor(), LibFhevmVersion.hcuLimitCeiling());
    }

    // -- The decision in force: a future stack is accepted by default, after the self-check ---------------------

    /// The chain's executor reads as future: the fork is accepted with no setting, wrapped, with the library's
    /// signers, and with one warning that says the self-check passed.
    function test_aFutureStackIsAcceptedByDefaultAfterTheSelfCheck() public {
        vm.skip(!forkable);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);
        vm.recordLogs();
        fhevm.createSelectFork(chain, blockNumber);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 warnings;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics.length == 0 || logs[i].topics[0] != keccak256("log(string)")) continue;
            string memory text = abi.decode(logs[i].data, (string));
            if (vm.contains(text, "FUTURE PROTOCOL")) {
                warnings++;
                assertTrue(vm.contains(text, FUTURE_EXECUTOR), "the warning does not name the future version");
                assertTrue(vm.contains(text, "self-check passed"), "the warning does not say the check passed");
            }
        }
        assertEq(warnings, 1, "not exactly one warning");
        assertEq(IFutureSigners(chain.kmsVerifier).getKmsSigners(), LocalHostBootstrap.kmsSigners(), "KMS signers");
        assertEq(
            IFutureSigners(chain.inputVerifier).getCoprocessorSigners(),
            LocalHostBootstrap.coprocessorSigners(),
            "coprocessor signers"
        );
    }

    /// Only `HCULimit` is newer, the five gated contracts are supported: the stack is still classified future, so
    /// it is wrapped rather than swapped, and the warning names `HCULimit`.
    function test_aStackWhoseOnlyNewerContractIsHcuLimitIsWrapped() public {
        vm.skip(!forkable);
        string memory futureHcuLimit = "HCULimit v9.0.0";
        _mockVersion(hcuLimit, futureHcuLimit);
        vm.recordLogs();
        fhevm.createSelectFork(chain, blockNumber);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bool warned;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics.length == 0 || logs[i].topics[0] != keccak256("log(string)")) continue;
            string memory text = abi.decode(logs[i].data, (string));
            if (vm.contains(text, "FUTURE PROTOCOL") && vm.contains(text, futureHcuLimit)) warned = true;
        }
        assertTrue(warned, "no FUTURE PROTOCOL warning naming HCULimit");
        (bool ok, bytes memory answer) = chain.fhevmExecutor.staticcall(abi.encodeWithSignature("IS_WRAPPER()"));
        assertTrue(ok && answer.length == 32 && abi.decode(answer, (bool)), "the executor is not wrapped");
    }

    /// The same future stack, whose `KMSVerifier` accepts every proof: the self-check refuses it, in a box that
    /// names the step and says to upgrade (FR-15). Doc: docs/troubleshooting.md, "A fork test fails with
    /// `FUTURE PROTOCOL REFUSED`".
    function test_aFutureStackWhoseSelfCheckFailsIsRefusedByName() public {
        vm.skip(!forkable);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);
        _mockKmsAcceptsEveryProof();
        vm.expectRevert(bytes(_refusedBox()));
        fhevm.createSelectFork(chain, blockNumber);
    }

    /// The warning says the self-check passed, so a refused stack must not log it, not even from the frame the
    /// refusal reverts: forge prints the logs of a reverted call in the failing test's trace.
    function test_aRefusedFutureStackLogsNoWarning() public {
        vm.skip(!forkable);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);
        _mockKmsAcceptsEveryProof();
        vm.recordLogs();
        try this.createSelectForkOf(chain, blockNumber) {
            fail("the future stack was accepted");
        } catch {}
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].topics.length == 0 || logs[i].topics[0] != keccak256("log(string)")) continue;
            string memory text = abi.decode(logs[i].data, (string));
            assertFalse(vm.contains(text, "self-check passed"), "a refused stack logged that the self-check passed");
        }
    }

    /// An external entry, so the test can catch the fork's refusal.
    function createSelectForkOf(FhevmChain memory target, uint256 atBlock) external {
        fhevm.createSelectFork(target, atBlock);
    }

    function _mockKmsAcceptsEveryProof() private {
        vm.mockCall(
            chain.kmsVerifier,
            abi.encodeWithSignature("verifyDecryptionEIP712KMSSignatures(bytes32[],bytes,bytes)"),
            abi.encode(true)
        );
    }

    function _refusedBox() private view returns (string memory) {
        string[] memory newer = new string[](1);
        newer[0] = string.concat(
            FUTURE_EXECUTOR, "  (this release vendors up to ", LibFhevmVersion.fhevmExecutorCeiling(), ")"
        );
        return LibFhevmFail.futureProtocolRefused(
            chain.fhevmGroup,
            chain.chainAlias,
            newer,
            "CheckKmsAcceptedAnAlteredValue",
            abi.encodeWithSelector(LibHackCheck.CheckKmsAcceptedAnAlteredValue.selector)
        );
    }

    /// One of the five gated contracts: refused before, refused after.
    function test_anUnreadableAclFailsLoudly() public {
        vm.skip(!forkable);
        _expectRefusedAfterRevert(chain.acl, "ACL", LibFhevmVersion.ACL_FLOOR, LibFhevmVersion.aclCeiling());
    }

    /// A third name is accepted on no chain.
    function test_aProtocolConfigWithAThirdNameFailsLoudly() public {
        vm.skip(!forkable);
        _expectRefusedAfter(
            chain.protocolConfig,
            "ProtocolConfigNext v0.2.0",
            "ProtocolConfig",
            LibFhevmVersion.PROTOCOL_CONFIG_FLOOR,
            LibFhevmVersion.protocolConfigCeiling()
        );
    }

    // -- Rule 1: the replica's name ----------------------------------------------------------------------------

    function test_theReplicaNameOfProtocolConfig() public virtual;

    /// The twin that almost fires: the canonical name is accepted on every chain.
    function test_theCanonicalNameOfProtocolConfigIsAccepted() public {
        vm.skip(!forkable);
        _expectAcceptedWith(chain.protocolConfig, "ProtocolConfig v0.2.0");
    }

    // -- The random generator on a future stack (owner, 2026-12-08: accepted, documented) ----------------------
    //
    // THE PROBLEM. Forking a chain whose protocol is newer than this library runs a self-check: it encrypts and
    // decrypts through the library, and both draw from forge's random generator (vm.randomUint). Forge rewinds no
    // generator, so every value the test draws after the fork differs from what the same seed gives without one.
    //
    // DO: call vm.setSeed AFTER fhevm.createSelectFork.        -> test_DO_seedAfterTheFork_valuesAreTheSeedsValues
    // AVOID: vm.setSeed BEFORE the fork, expecting its values.  -> test_AVOID_seedBeforeTheFork_valuesAreNotTheSeedsValues
    //
    // SCOPE: a supported stack draws nothing.                -> test_aSupportedStackForkDrawsNothingFromTheGenerator
    //
    // Doc: docs/guides/where-tests-run/fork-a-public-chain.md. A later version may stop drawing from the generator;
    // the DO pattern stays right either way.

    /// AVOID. The seed is set, then the fork prepares a future stack: the values drawn next are NOT those of the seed.
    function test_AVOID_seedBeforeTheFork_valuesAreNotTheSeedsValues() public {
        vm.skip(!forkable);
        uint256[3] memory seedsValues = _valuesOfSeed(SEED);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);

        // [!region avoidSeedBeforeFork]
        vm.setSeed(SEED); // AVOID: the fork below draws from the generator
        fhevm.createSelectFork(chain, blockNumber);
        uint256 value = vm.randomUint(); // not the seed's first value
        // [!endregion avoidSeedBeforeFork]

        assertNotEq(value, seedsValues[0], "the fork drew nothing: this limitation is gone, update the doc");
    }

    /// DO. The fork first, then the seed: the values drawn next ARE those of the seed, on any stack.
    function test_DO_seedAfterTheFork_valuesAreTheSeedsValues() public {
        vm.skip(!forkable);
        uint256[3] memory seedsValues = _valuesOfSeed(SEED);
        _mockVersion(chain.fhevmExecutor, FUTURE_EXECUTOR);

        // [!region seedAfterFork]
        fhevm.createSelectFork(chain, blockNumber);
        vm.setSeed(SEED); // DO: the fork is prepared, nothing draws from the generator any more
        // [!endregion seedAfterFork]

        for (uint256 i = 0; i < 3; i++) {
            assertEq(vm.randomUint(), seedsValues[i], "a seed set after the fork gives other values");
        }
    }

    /// SCOPE. A chain whose protocol the library supports runs no self-check: a seed set before its fork keeps its
    /// values. The limitation is the future stack's alone.
    function test_aSupportedStackForkDrawsNothingFromTheGenerator() public {
        vm.skip(!forkable);
        uint256[3] memory seedsValues = _valuesOfSeed(SEED);

        vm.setSeed(SEED);
        fhevm.createSelectFork(chain, blockNumber);

        for (uint256 i = 0; i < 3; i++) {
            assertEq(vm.randomUint(), seedsValues[i], "a fork of a supported stack drew from the generator");
        }
    }

    /// The first three values the seed gives, with no fork in between.
    function _valuesOfSeed(uint256 seed) private returns (uint256[3] memory values) {
        vm.setSeed(seed);
        values = [vm.randomUint(), vm.randomUint(), vm.randomUint()];
    }

    // -- Helpers ------------------------------------------------------------------------------------------------

    function _hcuFloor() internal pure returns (string memory) {
        return LibFhevmVersion.HCU_LIMIT_FLOOR;
    }

    function _mockVersion(address target, string memory version) internal {
        vm.mockCall(target, abi.encodeWithSelector(IVersioned.getVersion.selector), abi.encode(version));
    }

    function _expectRefusedAfter(
        address target,
        string memory version,
        string memory contractName,
        string memory floor,
        string memory ceiling
    ) internal {
        _mockVersion(target, version);
        vm.expectRevert(
            bytes(
                LibFhevmFail.versionMismatch(chain.fhevmGroup, chain.chainAlias, contractName, floor, ceiling, version)
            )
        );
        fhevm.createSelectFork(chain, blockNumber);
    }

    function _expectRefusedAfterRevert(
        address target,
        string memory contractName,
        string memory floor,
        string memory ceiling
    ) internal {
        vm.mockCallRevert(target, abi.encodeWithSelector(IVersioned.getVersion.selector), "");
        vm.expectRevert(
            bytes(LibFhevmFail.versionMismatch(chain.fhevmGroup, chain.chainAlias, contractName, floor, ceiling, ""))
        );
        fhevm.createSelectFork(chain, blockNumber);
    }

    function _expectAcceptedWith(address target, string memory version) internal {
        _mockVersion(target, version);
        fhevm.createSelectFork(chain, blockNumber);
        assertTrue(fhevm.isForked(), "not on a fork");
        assertEq(IVersioned(target).getVersion(), version, "the mock is not what the fork answers");
    }
}

/// Sepolia: the canonical chain of the testnet group (it has a `KMSGeneration`).
contract SepoliaFutureClassificationTest is FutureClassificationBase {
    function _group() internal pure override returns (string memory) {
        return "testnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "sepolia";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "SEPOLIA_FORK_BLOCK";
    }

    /// Rule 1, canonical chain: the replica's name is refused, loudly.
    function test_theReplicaNameOfProtocolConfig() public override {
        vm.skip(!forkable);
        _expectRefusedAfter(
            chain.protocolConfig,
            "ProtocolConfigReplica v0.2.0",
            "ProtocolConfig",
            LibFhevmVersion.PROTOCOL_CONFIG_FLOOR,
            LibFhevmVersion.protocolConfigCeiling()
        );
    }

    /// `KMSGeneration` is not in the five-contract gate either: today an unreadable one is let through.
    function test_anUnreadableKmsGenerationFailsLoudly() public {
        vm.skip(!forkable);
        _expectRefusedAfterRevert(
            chain.kmsGeneration,
            "KMSGeneration",
            LibFhevmVersion.KMS_GENERATION_FLOOR,
            LibFhevmVersion.kmsGenerationCeiling()
        );
    }
}

/// BNB Smart Chain testnet: a non-canonical chain of the testnet group.
contract BnbTestnetFutureClassificationTest is FutureClassificationBase {
    function _group() internal pure override returns (string memory) {
        return "testnet";
    }

    function _alias() internal pure override returns (string memory) {
        return "bnb_smart_chain_testnet";
    }

    function _blockVariable() internal pure override returns (string memory) {
        return "BNB_SMART_CHAIN_TESTNET_FORK_BLOCK";
    }

    /// Rule 1, non-canonical chain: the replica's name is accepted.
    function test_theReplicaNameOfProtocolConfig() public override {
        vm.skip(!forkable);
        _expectAcceptedWith(chain.protocolConfig, "ProtocolConfigReplica v0.2.0");
    }
}
