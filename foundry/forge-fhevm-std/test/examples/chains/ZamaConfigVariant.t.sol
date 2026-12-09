// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {ZamaEthereumConfig} from "./contracts/zama-config-foo/ZamaConfig.sol";
import {AddOne} from "./ZamaConfigUnknownChain.t.sol";

/// The production contract `AddOneEthereum`, compiled against the variant of `ZamaConfig` that lists foo. A project
/// gets the same build with a remapping in a build profile; this test imports the variant directly.
contract AddOneEthereumWithFoo is AddOne, ZamaEthereumConfig {}

/**
 * @notice A variant of `ZamaConfig` that lists the chain foo, chain id 0xdeadbeef: the production contract deploys on
 *         foo, with no test variant. The revert without the variant is in `ZamaConfigUnknownChainExample`.
 *
 *         No network: chain foo does not exist, so `setUp` stands in for forking it. It sets the chain id of the
 *         in-memory stack to 0xdeadbeef, and the variant gives foo the addresses of the in-memory stack.
 */
contract ZamaConfigVariantExample is TestFhevm {
    address internal constant ALICE = address(0xA11CE);

    function setUp() public override {
        super.setUp();
        vm.chainId(0xdeadbeef); // stands in for forking chain foo
    }

    // [!region doVariant]
    /// DO: compiled against a `ZamaConfig` that lists foo, the production contract deploys on foo.
    function test_DO_aZamaConfigThatListsFoo_deploysTheProductionContract() public {
        assertEq(block.chainid, 0xdeadbeef); // the fork of foo

        AddOneEthereumWithFoo addOne = new AddOneEthereumWithFoo();

        (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(addOne), ALICE);
        vm.prank(ALICE);
        addOne.addOne(input, proof);
        assertEq(decryptPublic(addOne.result()), 42);
    }

    // [!endregion doVariant]
}
