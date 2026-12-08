// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {DevnetChainsRegistry} from "../shared/DevnetChains.sol";

/// A dApp bound to the deployment its constructor names: it adds one to an encrypted input and makes the sum
/// publicly decryptable.
contract AddOneDapp {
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

/**
 * @notice A dApp configured for another deployment than the fork's entry behaves as in production (FHEVM +
 *         SDK), fix proposal FP-2.
 *
 * @dev In production nothing compares the dApp with the deployment the client uses (fhevm v0.14.x): the SDK
 *      checks only that `contractAddress` is an address, the coprocessor checks the proof against its own host
 *      ACL, and the host `InputVerifier` checks the chain id, the handle version and the coprocessor
 *      signatures. The encryption succeeds; the dApp fails at its own FHE calls, at the addresses its config
 *      names. The simulation must do the same: `encrypt*` never checks the dApp, whether it is named by the
 *      first call on the fork or a later one, and a dApp that failed leaves the fork usable.
 *
 *      Measured on the live chains: mainnet's host contracts have no code on Sepolia and testnet's none on
 *      Ethereum, so such a dApp reverts with empty data, as a call to an address with no code does. Devnet's
 *      do exist on Sepolia: a testnet proof reaches devnet's `InputVerifier`, which does not know the signers
 *      and reverts with `InvalidSigner`.
 */
abstract contract DappOfAnotherDeploymentBase is TestFhevm, DevnetChainsRegistry {
    address internal constant ALICE = address(0xA11CE);
    bytes4 internal constant INVALID_SIGNER = bytes4(keccak256("InvalidSigner(address)"));

    function _dappOf(FhevmChain memory chain) internal returns (AddOneDapp) {
        return new AddOneDapp(
            CoprocessorConfig({
                ACLAddress: chain.acl, CoprocessorAddress: chain.fhevmExecutor, KMSVerifierAddress: chain.kmsVerifier
            })
        );
    }

    /// The encryption for `dapp` succeeds (a revert here fails the test); the dApp's call fails, and its revert
    /// data is returned.
    function _encryptSucceedsAndTheDappReverts(AddOneDapp dapp) internal returns (bytes memory revertData) {
        (externalEuint64 input, bytes memory proof) = encryptUint64(5, address(dapp), ALICE);
        vm.prank(ALICE);
        (bool ok, bytes memory ret) = address(dapp).call(abi.encodeCall(AddOneDapp.addOne, (input, proof)));
        assertFalse(ok, "the dApp of another deployment must fail at its own FHE call");
        return ret;
    }

    /// The dApp of the fork's own deployment works end to end.
    function _theDappWorks(AddOneDapp dapp, uint64 value) internal {
        (externalEuint64 input, bytes memory proof) = encryptUint64(value, address(dapp), ALICE);
        vm.prank(ALICE);
        dapp.addOne(input, proof);
        assertEq(decryptPublic(dapp.result()), value + 1, "the dApp of the fork's deployment works");
    }
}

/// Sepolia forked with the testnet entry.
contract DappOfAnotherDeploymentOnSepoliaTest is DappOfAnotherDeploymentBase {
    FhevmChain internal testnet;
    FhevmChain internal mainnet;
    uint256 internal blockNumber;
    bool internal enabled;

    function setUp() public override {
        if (!ForkBlocks.enabled("sepolia")) return;
        testnet = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        mainnet = getFhevmChain("mainnet", "mainnet");
        blockNumber = ForkBlocks.pinnedOrRecent(testnet.rpcUrl, "SEPOLIA_FORK_BLOCK");
        enabled = true;
    }

    /// The scenario as a user writes it: the testnet dApp first, the mainnet dApp later.
    function test_aMainnetDappNamedLater_itsEncryptionSucceedsAndItRevertsWithEmptyData() public {
        vm.skip(!enabled);
        fhevm.createSelectFork(testnet, blockNumber);
        AddOneDapp testnetToken = _dappOf(testnet);
        AddOneDapp mainnetToken = _dappOf(mainnet);

        _theDappWorks(testnetToken, 1);
        assertEq(_encryptSucceedsAndTheDappReverts(mainnetToken).length, 0, "empty revert: no code at its executor");
    }

    /// The same dApp named by the FIRST call on the fork: production does not look at it either, so the order
    /// of the calls changes nothing.
    function test_aMainnetDappNamedFirst_itsEncryptionSucceedsAndItRevertsWithEmptyData() public {
        vm.skip(!enabled);
        fhevm.createSelectFork(testnet, blockNumber);
        AddOneDapp mainnetToken = _dappOf(mainnet);

        assertEq(_encryptSucceedsAndTheDappReverts(mainnetToken).length, 0, "empty revert: no code at its executor");
    }

    /// A dApp that failed does not make the fork unusable: the testnet dApp, named after it, works.
    function test_afterAMainnetDappFailed_theTestnetDappStillWorks() public {
        vm.skip(!enabled);
        fhevm.createSelectFork(testnet, blockNumber);
        AddOneDapp mainnetToken = _dappOf(mainnet);
        AddOneDapp testnetToken = _dappOf(testnet);

        _encryptSucceedsAndTheDappReverts(mainnetToken);
        _theDappWorks(testnetToken, 1);
    }

    /// Devnet's host contracts exist on Sepolia, so the proof reaches its `InputVerifier`, which refuses
    /// signers it does not know, as it refuses testnet's coprocessors in production. Devnet is not built in
    /// (fix proposal FP-9): its entries are registered from the test-side fixture.
    function test_aDevnetDapp_itsEncryptionSucceedsAndItRevertsWithInvalidSigner() public {
        vm.skip(!enabled);
        registerDevnetChains();
        FhevmChain memory devnet = getFhevmChain("devnet", "sepolia");
        fhevm.createSelectFork(testnet, blockNumber);
        AddOneDapp devnetToken = _dappOf(devnet);

        bytes memory ret = _encryptSucceedsAndTheDappReverts(devnetToken);
        assertEq(ret.length, 36, "InvalidSigner(address)");
        // The first four bytes ARE the selector: a deliberate truncation, not a value that could be lost.
        // forge-lint: disable-next-line(unsafe-typecast)
        assertEq(bytes4(ret), INVALID_SIGNER, "InvalidSigner, from devnet's InputVerifier");
    }
}

/// Ethereum forked with the mainnet entry: the other direction.
contract DappOfAnotherDeploymentOnMainnetTest is DappOfAnotherDeploymentBase {
    FhevmChain internal mainnet;
    FhevmChain internal testnet;
    uint256 internal blockNumber;
    bool internal enabled;

    function setUp() public override {
        if (!ForkBlocks.enabled("mainnet")) return;
        mainnet = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "mainnet"), "mainnet");
        testnet = getFhevmChain("testnet", "sepolia");
        blockNumber = ForkBlocks.pinnedOrRecent(mainnet.rpcUrl, "MAINNET_FORK_BLOCK");
        enabled = true;
    }

    function test_aTestnetDapp_itsEncryptionSucceedsAndItRevertsWithEmptyData() public {
        vm.skip(!enabled);
        fhevm.createSelectFork(mainnet, blockNumber);
        AddOneDapp mainnetToken = _dappOf(mainnet);
        AddOneDapp testnetToken = _dappOf(testnet);

        _theDappWorks(mainnetToken, 41);
        assertEq(_encryptSucceedsAndTheDappReverts(testnetToken).length, 0, "empty revert: no code at its executor");
    }
}
