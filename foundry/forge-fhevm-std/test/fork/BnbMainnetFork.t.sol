// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/// A dApp deployed on the fork: it adds one to an encrypted input and makes the sum publicly decryptable.
/// The installed `ZamaConfig` has no entry for chain 56, so the constructor takes the addresses of the
/// stack, as `ZamaConfig` would give them on a chain it knows.
contract AddOneOnBnbDapp {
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
 * @notice Fork BNB Smart Chain mainnet, deploy a dApp against its FHEVM stack, add one to an encrypted
 *         value, decrypt the sum. No dApp of ours lives on BNB mainnet, so the test deploys one on the fork.
 *
 *          BNB_SMART_CHAIN_RPC_URL=https://bsc-rpc.publicnode.com forge test --match-contract BnbMainnetFork
 */
contract BnbMainnetForkTest is TestFhevm {
    address internal constant ALICE = address(0xA11CE);

    FhevmChain internal bnb;
    bool internal forked;

    function setUp() public override {
        // Opt in: foundry.toml declares no endpoint for this alias, so the test runs only when
        // BNB_SMART_CHAIN_RPC_URL is set, and skips offline.
        if (!ForkBlocks.enabled("bnb_smart_chain")) return;

        bnb = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "bnb_smart_chain"), "bnb_smart_chain");
        // BNB_SMART_CHAIN_FORK_BLOCK pins the block (the test engine sets it from ALL_TESTS.json); unset, a recent block.
        fhevm.createSelectFork(bnb, ForkBlocks.pinnedOrRecent(bnb.rpcUrl, "BNB_SMART_CHAIN_FORK_BLOCK"));
        forked = true;
    }

    function test_addOneOnBnbMainnetAndDecrypt() public {
        vm.skip(!forked);
        assertEq(block.chainid, 56);

        AddOneOnBnbDapp dapp = new AddOneOnBnbDapp(
            CoprocessorConfig({
                ACLAddress: bnb.acl, CoprocessorAddress: bnb.fhevmExecutor, KMSVerifierAddress: bnb.kmsVerifier
            })
        );

        (externalEuint64 input, bytes memory proof) = encryptUint64(41, address(dapp), ALICE);
        vm.prank(ALICE);
        dapp.addOne(input, proof);

        assertEq(decryptPublic(dapp.result()), 42);
    }
}
