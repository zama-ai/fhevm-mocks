// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

// [!region imports]
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
// [!endregion imports]
import {ZamaConfig, ZamaEthereumConfig, ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {FhevmProtocolConfig} from "../../../pkg/src/IFhevm.sol";

/// The logic of the contract under test, apart from where it finds the FHEVM stack.
abstract contract AddOne {
    euint64 private _result;

    function addOne(externalEuint64 input, bytes calldata inputProof) external {
        _result = FHE.add(FHE.fromExternal(input, inputProof), 1);
        FHE.allowThis(_result);
        FHE.makePubliclyDecryptable(_result);
    }

    function result() external view returns (euint64) {
        return _result;
    }
}

/// The production contract: `ZamaEthereumConfig` picks the stack from `block.chainid`.
contract AddOneEthereum is AddOne, ZamaEthereumConfig {}

/// The same logic with `ZamaMultiChainConfig`, the config of every chain that `ZamaConfig` knows.
contract AddOneMultiChain is AddOne, ZamaMultiChainConfig {}

// [!region testVariant]
/// The test variant of the contract: the constructor receives the FHEVM stack instead of reading `ZamaConfig`.
contract AddOneOnForkedStack is AddOne {
    constructor(CoprocessorConfig memory forkConfig) {
        FHE.setCoprocessor(forkConfig);
    }
}

// [!endregion testVariant]

/**
 * @notice Deploy a contract on a chain that `ZamaConfig` does not know: the fictional chain `foo`, chain id
 *         0xdeadbeef.
 *
 *         THE PROBLEM. A fork keeps the chain id of the chain. `ZamaConfig` has no case for 0xdeadbeef, so the
 *         constructor of every config contract reverts with `ZamaProtocolUnsupported()`.
 *
 *         DO: deploy a test variant whose constructor receives the stack of the run, from `fhevm.protocol()`.
 *         The `vm.chainId(31337)` trap shows only on a real fork: see test/fork/ZamaConfigChainId31337BnbMainnet.t.sol.
 *
 *         No network: chain foo does not exist, so `setUp` stands in for registering and forking it. It sets the
 *         chain id of the in-memory stack to 0xdeadbeef; the stack of the run is then the in-memory one.
 */
contract ZamaConfigUnknownChainExample is TestFhevm {
    address internal constant ALICE = address(0xA11CE);
    uint256 internal constant FOO_CHAIN_ID = 0xdeadbeef;

    function setUp() public override {
        super.setUp();
        vm.chainId(FOO_CHAIN_ID); // stands in for registering and forking chain foo
    }

    // [!region avoidZamaConfig]
    /// On the fork of chain foo, a contract that reads `ZamaConfig` cannot be deployed.
    function test_AVOID_deployAZamaConfigContractOnChainFoo_reverts() public {
        assertEq(block.chainid, 0xdeadbeef); // the fork keeps the chain id of foo

        vm.expectRevert(ZamaConfig.ZamaProtocolUnsupported.selector);
        new AddOneEthereum(); // ZamaEthereumConfig knows no stack for chain 0xdeadbeef

        vm.expectRevert(ZamaConfig.ZamaProtocolUnsupported.selector);
        new AddOneMultiChain(); // neither does ZamaMultiChainConfig
    }

    // [!endregion avoidZamaConfig]

    // [!region doForkedStack]
    /// DO: on the fork of foo, deploy the test variant with the FHEVM stack of the fork.
    function test_DO_deployWithTheStackOfTheFork_computesAndDecrypts() public {
        // 1. The test forked foo: the fork keeps the chain id of foo.
        assertEq(block.chainid, 0xdeadbeef);

        // 2. ZamaConfig has no entry for foo: the production contract reverts.
        vm.expectRevert(ZamaConfig.ZamaProtocolUnsupported.selector);
        new AddOneEthereum();

        // 3. The contract cannot find the stack of the fork, so the test passes it to the test variant.
        FhevmProtocolConfig memory forkStack = fhevm.protocol();
        AddOneOnForkedStack addOne = new AddOneOnForkedStack(
            CoprocessorConfig({
                ACLAddress: forkStack.acl,
                CoprocessorAddress: forkStack.executor,
                KMSVerifierAddress: forkStack.kmsVerifier
            })
        );

        // 4. The contract computes on foo.
        (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
        vm.prank(ALICE);
        addOne.addOne(input, proof);
        assertEq(decryptPublic(addOne.result()), 42);
    }

    // [!endregion doForkedStack]
}
