// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/// A dApp deployed on the fork: it adds one to an encrypted input and makes the sum publicly decryptable.
/// The constructor takes the addresses of the stack from the chain table, as the dApp of `BnbMainnetFork`
/// does.
contract AddOneOnMainnetDapp {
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
 * @notice Fork Ethereum mainnet, deploy a dApp against its FHEVM stack, add one to an encrypted value,
 *         decrypt the sum: `BnbMainnetFork` on the first chain of the mainnet stack.
 *
 *          MAINNET_RPC_URL=https://ethereum-rpc.publicnode.com forge test --match-contract '^MainnetForkTest$'
 */
contract MainnetForkTest is TestFhevm {
    address internal constant ALICE = address(0xA11CE);

    FhevmChain internal mainnet;
    bool internal forked;

    function setUp() public override {
        // foundry.toml declares an endpoint for `mainnet`, so only FHEVM_SKIP_RPC_TESTS skips this test.
        if (!ForkBlocks.enabled("mainnet")) return;

        mainnet = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "mainnet"), "mainnet");
        // MAINNET_FORK_BLOCK pins the block (the test engine sets it from ALL_TESTS.json); unset, a recent block.
        fhevm.createSelectFork(mainnet, ForkBlocks.pinnedOrRecent(mainnet.rpcUrl, "MAINNET_FORK_BLOCK"));
        forked = true;
    }

    function test_addOneOnMainnetAndDecrypt() public {
        vm.skip(!forked);
        assertEq(block.chainid, 1);

        AddOneOnMainnetDapp dapp = new AddOneOnMainnetDapp(
            CoprocessorConfig({
                ACLAddress: mainnet.acl,
                CoprocessorAddress: mainnet.fhevmExecutor,
                KMSVerifierAddress: mainnet.kmsVerifier
            })
        );

        (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(dapp), ALICE);
        vm.prank(ALICE);
        dapp.addOne(input, proof);

        assertEq(decryptPublic(dapp.result()), 42);
    }
}
