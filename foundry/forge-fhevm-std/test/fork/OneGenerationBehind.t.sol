// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibFhevmProtocol} from "../../pkg/src/_private/LibFhevmProtocol.sol";
import {FhevmGeneration, LibFhevmVersion} from "../../pkg/src/_private/LibFhevmVersion.sol";
import {LibCleartextProbe} from "../../pkg/src/_host/shared/LibCleartextProbe.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

interface IVersionedStack {
    function getVersion() external view returns (string memory);
}

/// A dApp deployed on the fork against the stack the test names: it adds one to an encrypted input and makes the sum
/// publicly decryptable (as `AddOneOnMainnetDapp`).
contract AddOneBehindDapp {
    euint64 private _result;

    constructor(CoprocessorConfig memory config) {
        FHE.setCoprocessor(config);
    }

    function addOne(externalEuint64 input, bytes calldata inputProof) external {
        _result = FHE.add(FHE.fromExternal(input, inputProof), 1);
        FHE.allowThis(_result);
        FHE.makePubliclyDecryptable(_result);
    }

    function result() external view returns (euint64) {
        return _result;
    }
}

/// @dev The executor names its `HCULimit`; no chain entry does.
interface IHcuLimitOfExecutor {
    // The name is the executor's, not a choice.
    // forge-lint: disable-next-line(mixed-case-function)
    function getHCULimitAddress() external view returns (address);
}

/**
 * @notice A FORK OF A STACK ONE GENERATION BEHIND, at a pinned block of Sepolia: the library upgrades the stack on the
 *         fork, then prepares it as any stack of this generation, and the real chain never moves. Two stacks, two
 *         paths of the engine:
 *
 *         - the Zama testnet stack, a PRODUCTION stack: upgraded on the fork, then swapped (or, in the test build's
 *           rehearsal run, taken down the newer-stack path);
 *         - the cleartext stack `cleartext-v13-sepolia-2026-10-05-1` (deployments/ethereum_sepolia/), a CLEARTEXT
 *           stack on a public chain: upgraded on the fork, and its store kept.
 *
 * @dev WHY PINNED. Which stack is a generation behind today is a fact about the chains, and on the 0.14 line no
 *      listed stack is (`ForkResolutionTest.test_aStackOneGenerationBehindIsUpgradedOnTheFork` skips for that
 *      reason). A block before each stack's own v13 -> v14 upgrade is one generation behind forever. Each test
 *      first asserts that its block still classifies as `Previous`, so a wrong block fails loudly instead of
 *      testing nothing.
 */
contract OneGenerationBehindTest is TestFhevm {
    /// @dev The last block before the Zama testnet stack moved from v13 to v14 (owner, 2026-12-08). Measured the same
    ///      day: at 12019645 every host contract answers the previous line's version (ACL v0.4.0, FHEVMExecutor
    ///      v0.5.0, KMSVerifier v0.3.0, ProtocolConfig v0.1.0, KMSGeneration v0.1.0, HCULimit v0.3.0); at 12019646,
    ///      all at once, this line's floors.
    uint256 internal constant TESTNET_LAST_V13_BLOCK = 12_019_645;

    /// @dev The last block before the cleartext stack's v13 -> v14 upgrade re-pointed its first proxy (record
    ///      `01-upgrade-v14.0-2026-11-17`, event `first` at 12155485). Its executor answers v0.5.0 here.
    uint256 internal constant CLEARTEXT_LAST_V13_BLOCK = 12_155_484;

    /// @dev The group this file names the cleartext stack with: it is in no table, so the test registers it.
    string internal constant CLEARTEXT_GROUP = "cleartext_v13_sepolia";

    address internal constant ALICE = address(0xA11CE);

    bool internal forked;

    /// @dev Both blocks are older than what a public endpoint keeps: measured in `make ci` (2026-12-08), the public
    ///      Sepolia endpoints answered "pruned history" and HTTP 403. The tests need the archive endpoint of the run,
    ///      `SEPOLIA_RPC_URL`, as `SpecBase._specArchive` does for block 1, and skip with that reason without one.
    function setUp() public override {
        super.setUp();
        forked = ForkBlocks.enabled("sepolia") && bytes(vm.envOr("SEPOLIA_RPC_URL", string(""))).length != 0;
    }

    /// ROW 10. A production stack one generation behind: upgraded on the fork, and it works.
    function test_aProductionStackOneGenerationBehindIsUpgradedOnTheFork() public {
        vm.skip(!forked, "needs an archive RPC in SEPOLIA_RPC_URL (or FHEVM_SKIP_RPC_TESTS set)");
        FhevmChain memory chain = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        _upgradedOnTheForkOnly(chain, TESTNET_LAST_V13_BLOCK, false);
    }

    /// ROW 11. A cleartext stack on a public chain, one generation behind: upgraded on the fork, and it works.
    function test_aCleartextStackOnAPublicChainOneGenerationBehindIsUpgradedOnTheFork() public {
        vm.skip(!forked, "needs an archive RPC in SEPOLIA_RPC_URL (or FHEVM_SKIP_RPC_TESTS set)");
        FhevmChain memory testnet = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        setFhevmChain(
            "sepolia",
            FhevmChainData({
                fhevmGroup: CLEARTEXT_GROUP,
                chainId: testnet.chainId,
                rpcUrl: testnet.rpcUrl,
                relayerUrl: "",
                acl: 0xda065e59B89aE073319a04c68ad4C3440665C1E2,
                fhevmExecutor: 0xEe5a510A6DF73827B3cb8A49D2d424c79fC4e590,
                inputVerifier: 0xC8321bBACA33A3083231eb998e3a28Da6a661C6e,
                kmsVerifier: 0xd7dD9AfDF57442C1345a67c699f69B10B4dDc330,
                protocolConfig: 0x7C9d5217026f700BDc29271765927B60CF3aF5ac,
                kmsGeneration: 0x612D731671990e5c297e1526B50593856B0300e6,
                decryption: address(0),
                inputVerification: address(0)
            })
        );
        FhevmChain memory chain = getFhevmChain(CLEARTEXT_GROUP, "sepolia");
        _upgradedOnTheForkOnly(chain, CLEARTEXT_LAST_V13_BLOCK, true);
    }

    function _upgradedOnTheForkOnly(FhevmChain memory chain, uint256 blockNumber, bool cleartext) private {
        // The fixture: a plain fork at the block, untouched by the library, is one generation behind.
        vm.createSelectFork(chain.rpcUrl, blockNumber);
        assertEq(LibCleartextProbe.isCleartext(chain.fhevmExecutor), cleartext, "fixture: not the kind of stack named");
        assertEq(
            uint8(_generationOf(chain)), uint8(FhevmGeneration.Previous), "fixture: not one generation behind here"
        );
        string memory aclBefore = IVersionedStack(chain.acl).getVersion();

        fhevm.createSelectFork(chain, blockNumber);

        assertEq(IVersionedStack(chain.acl).getVersion(), LibFhevmVersion.aclCeiling(), "the ACL was not upgraded");
        assertEq(
            IVersionedStack(chain.protocolConfig).getVersion(),
            LibFhevmVersion.protocolConfigCeiling(),
            "the ProtocolConfig was not upgraded"
        );
        assertEq(LibFhevmProtocol.currentConfig().acl, chain.acl, "the stack was not upgraded in place");
        // The upgraded stack works: an input, an addition, a public decryption.
        AddOneBehindDapp dapp = new AddOneBehindDapp(
            CoprocessorConfig({
                ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
            })
        );
        (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(dapp), ALICE);
        vm.prank(ALICE);
        dapp.addOne(input, proof);
        assertEq(decryptPublic(dapp.result()), 42, "the upgraded stack does not compute");

        vm.createSelectFork(chain.rpcUrl, blockNumber);
        assertEq(IVersionedStack(chain.acl).getVersion(), aclBefore, "the real chain moved");
    }

    function _generationOf(FhevmChain memory chain) private view returns (FhevmGeneration) {
        return LibFhevmVersion.classify(
            LibFhevmVersion.read(
                chain.acl,
                chain.fhevmExecutor,
                chain.kmsVerifier,
                chain.inputVerifier,
                IHcuLimitOfExecutor(chain.fhevmExecutor).getHCULimitAddress(),
                chain.protocolConfig,
                chain.kmsGeneration
            )
        );
    }
}
