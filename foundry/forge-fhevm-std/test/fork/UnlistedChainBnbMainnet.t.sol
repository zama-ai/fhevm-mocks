// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/**
 * @notice Fork a chain that runs FHEVM but that the table of the installed version does not list.
 *
 *         THE PROBLEM. Zama deploys FHEVM on new chains between versions of the library. A test registers the
 *         missing stack with `setFhevmChain`. When a later version lists the chain, a registration under another
 *         alias than the built-in one reverts: the chain id is already taken in the group.
 *
 *         DO: register under the forge-std alias, and only when the installed table has no stack of the group
 *         for the chain id. AVOID: an unguarded registration under another alias.
 *
 *         BNB Smart Chain mainnet (56) is listed in this version, so these tests play the part of the later
 *         version: the table already holds the chain that the test registers.
 *
 *          BNB_SMART_CHAIN_RPC_URL=https://bsc-rpc.publicnode.com ./forge-test.sh --match-contract BnbMainnetUnlistedChainTest
 */
contract BnbMainnetUnlistedChainTest is TestFhevm {
    // [!region registerMissingChain]
    /// Registers the BNB Smart Chain mainnet stack when the installed table does not list it.
    function _registerBnbMainnet() internal {
        // The addresses of the contract addresses page of the protocol.
        FhevmChainData memory bnbMainnet = FhevmChainData({
            fhevmGroup: "mainnet",
            chainId: 56,
            rpcUrl: "", // empty: the RPC URL of the alias `bnb_smart_chain`, as for a built-in chain
            relayerUrl: "https://relayer.mainnet.zama.org",
            acl: 0xf54F39596A0CADd7b6f3611053e710CC334f5bc9,
            fhevmExecutor: 0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25,
            inputVerifier: 0x0F2F81FCE830d920B83fF67BA0b3CB2F1eD05104,
            kmsVerifier: 0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F,
            protocolConfig: 0xe66Ce856Eb5206237b3F5e6bC33B76aeEE05D839,
            kmsGeneration: address(0), // BNB is not the canonical chain of `mainnet`
            decryption: 0x0f6024a97684f7d90ddb0fAAD79cB15F2C888D24,
            inputVerification: 0xcB1bB072f38bdAF0F328CdEf1Fc6eDa1DF029287
        });
        if (!_hasStack(getFhevmChains(56), "mainnet")) setFhevmChain("bnb_smart_chain", bnbMainnet);
    }

    /// Whether `stacks` holds a stack of `group`.
    function _hasStack(FhevmChain[] memory stacks, string memory group) internal pure returns (bool) {
        for (uint256 i = 0; i < stacks.length; i++) {
            if (keccak256(bytes(stacks[i].fhevmGroup)) == keccak256(bytes(group))) return true;
        }
        return false;
    }

    // [!endregion registerMissingChain]

    // [!region avoidOtherAlias]
    /// AVOID: an unguarded registration under another alias. Once the table lists chain 56, the call reverts.
    function test_AVOID_registerAListedChainUnderAnotherAlias_reverts() public {
        FhevmChain memory bnbMainnet = getFhevmChain("mainnet", "bnb_smart_chain");

        vm.expectRevert(
            bytes(
                'StdFhevmChains setFhevmChain(string,FhevmChainData): Chain ID 56 already used by "bnb_smart_chain" in FHEVM group "mainnet".'
            )
        );
        this.setFhevmChainExternally("bsc", bnbMainnet); // AVOID: "bsc" is not the forge-std alias of chain 56
    }

    // [!endregion avoidOtherAlias]

    /// DO: on a chain that the table lists, the guarded registration does nothing, and the built-in stack stays.
    function test_DO_guardedRegistrationOnAListedChain_keepsTheBuiltInStack() public {
        FhevmChain memory builtIn = getFhevmChain("mainnet", "bnb_smart_chain");

        _registerBnbMainnet();

        assertEq(getFhevmChains(56).length, 1, "one stack for chain 56, the built-in one");
        assertEq(getFhevmChain("mainnet", "bnb_smart_chain").acl, builtIn.acl, "the built-in ACL");
    }

    /// DO: a chain id that the table does not hold registers in its group, and the table then lists it.
    function test_DO_aChainMissingFromTheTableRegisters() public {
        uint256 missingChainId = 424242;
        assertEq(getFhevmChains(missingChainId).length, 0, "missing from the table");
        FhevmChain memory stack = getFhevmChain("mainnet", "bnb_smart_chain");
        stack.chainId = missingChainId;

        setFhevmChain("missing_chain", stack);

        assertEq(getFhevmChains(missingChainId).length, 1, "listed after the registration");
        assertEq(getFhevmChain("mainnet", missingChainId).chainAlias, "missing_chain");
    }

    /// DO: a registered stack forks as a built-in one: `fhevm.createSelectFork` points the library at the
    /// addresses of the registration. The registration is unguarded here, so that the test registers even
    /// though the table lists chain 56.
    function test_DO_registerTheStackThenFork() public {
        vm.skip(!ForkBlocks.enabled("bnb_smart_chain"));
        FhevmChain memory registered = getFhevmChain("mainnet", "bnb_smart_chain");
        registered.rpcUrl = "";
        setFhevmChain("bnb_smart_chain", registered);

        FhevmChain memory bnbMainnet =
            ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "bnb_smart_chain"), "bnb_smart_chain");
        fhevm.createSelectFork(bnbMainnet, ForkBlocks.pinnedOrRecent(bnbMainnet.rpcUrl, "BNB_SMART_CHAIN_FORK_BLOCK"));

        assertEq(block.chainid, 56);
        assertEq(fhevm.protocol().acl, registered.acl, "the ACL of the registration");
        assertEq(fhevm.protocol().executor, registered.fhevmExecutor);
        assertEq(fhevm.protocol().kmsVerifier, registered.kmsVerifier);
    }

    function setFhevmChainExternally(string memory chainAlias, FhevmChain memory chain) external {
        setFhevmChain(chainAlias, chain);
    }
}
