// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {FHEVM_MAINNET_GROUP, FHEVM_TESTNET_GROUP, FHEVM_LOCAL_GROUP} from "../../../pkg/src/StdFhevmChains.sol";

/// @notice The examples of the chain table: quoted from their regions. No network: the functions read the table and
///         the RPC configuration of the run, and fork nothing.
contract ChainsExample is TestFhevm {
    // [!region getFhevmChain]
    function test_readAChainOfTheTable() public {
        FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");
        assertEq(sepolia.chainId, 11155111);
        assertEq(sepolia.fhevmGroup, FHEVM_TESTNET_GROUP);

        // The alias alone: the default group of the alias, the testnet for sepolia.
        assertEq(getFhevmChain("sepolia").acl, sepolia.acl);

        // A group and a chain id.
        assertEq(getFhevmChain("testnet", 11155111).chainAlias, "sepolia");
    }

    // [!endregion getFhevmChain]

    // [!region groups]
    function test_theGroupsOfTheTable() public pure {
        assertEq(FHEVM_MAINNET_GROUP, "mainnet");
        assertEq(FHEVM_TESTNET_GROUP, "testnet");
        // The cleartext stack of the library: the in-memory stack, anvil, and a chain with no FHEVM protocol.
        assertEq(FHEVM_LOCAL_GROUP, "local");
    }

    // [!endregion groups]

    // [!region initialDefaultGroups]
    function test_theDefaultGroupsAtTheStartOfATest() public {
        assertEq(defaultFhevmGroup("anvil"), FHEVM_LOCAL_GROUP);
        assertEq(defaultFhevmGroup("mainnet"), FHEVM_MAINNET_GROUP);
        assertEq(defaultFhevmGroup("polygon"), FHEVM_MAINNET_GROUP);
        assertEq(defaultFhevmGroup("sepolia"), FHEVM_TESTNET_GROUP);
        assertEq(defaultFhevmGroup("polygon_amoy"), FHEVM_TESTNET_GROUP);
        assertEq(defaultFhevmGroup("bnb_smart_chain_testnet"), FHEVM_TESTNET_GROUP);
        assertEq(defaultFhevmGroup("bnb_smart_chain"), FHEVM_MAINNET_GROUP);

        // An alias that the table does not hold has no default group.
        assertEq(defaultFhevmGroup("arbitrum"), "");
    }

    // [!endregion initialDefaultGroups]

    // [!region defaultGroup]
    function test_changeTheDefaultGroupOfAnAlias() public {
        assertEq(defaultFhevmGroup("sepolia"), FHEVM_TESTNET_GROUP);

        // A second stack on Sepolia: a cleartext deployment of your own, registered in the local group.
        FhevmChain memory own = cleartextChain("sepolia");
        own.chainId = 11155111;
        setFhevmChain("sepolia", own);

        setDefaultFhevmGroup("sepolia", FHEVM_LOCAL_GROUP);

        assertEq(getFhevmChain("sepolia").fhevmGroup, FHEVM_LOCAL_GROUP);
    }

    // [!endregion defaultGroup]

    // [!region listChains]
    function test_listTheChainsOfTheTable() public {
        // The built-in table holds one stack on Sepolia: the testnet one.
        FhevmChain[] memory onSepolia = getFhevmChains(11155111);
        assertEq(onSepolia.length, 1);

        FhevmChain[] memory all = fhevmChains();
        assertGt(all.length, onSepolia.length);
    }

    // [!endregion listChains]

    // [!region setFhevmChain]
    function test_useAnEndpointOfYourOwn() public {
        FhevmChain memory sepolia = getFhevmChain("testnet", "sepolia");
        sepolia.rpcUrl = "https://sepolia.example.org";

        setFhevmChain("sepolia", sepolia);

        assertEq(getFhevmChain("testnet", "sepolia").rpcUrl, "https://sepolia.example.org");
    }

    // [!endregion setFhevmChain]

    // [!region setFhevmChainData]
    function test_addAChainToTheTable() public {
        // A node of your own that runs the cleartext stack at the usual addresses, under chain id 1337.
        FhevmChain memory local = cleartextChain("anvil");
        setFhevmChain(
            "my_node",
            FhevmChainData({
                fhevmGroup: FHEVM_LOCAL_GROUP,
                chainId: 1337,
                rpcUrl: "http://127.0.0.1:9545",
                relayerUrl: "",
                acl: local.acl,
                fhevmExecutor: local.fhevmExecutor,
                inputVerifier: local.inputVerifier,
                kmsVerifier: local.kmsVerifier,
                protocolConfig: local.protocolConfig,
                kmsGeneration: local.kmsGeneration,
                decryption: local.decryption,
                inputVerification: local.inputVerification
            })
        );

        assertEq(getFhevmChain("local", "my_node").chainId, 1337);
    }

    // [!endregion setFhevmChainData]

    // [!region kmsGenerationAvoid]
    function test_AVOID_copyTheSepoliaEntryForAnotherChain_reverts() public {
        FhevmChain memory foo = getFhevmChain("testnet", "sepolia");
        foo.chainId = 0xdeadbeef; // AVOID: `kmsGeneration` is still the one of Sepolia

        vm.expectRevert(); // only Sepolia, the canonical chain of `testnet`, has a `kmsGeneration`
        this.register("foo", foo);
    }

    /// An external entry point, so that `vm.expectRevert` sees the revert of the internal `setFhevmChain`.
    function register(string memory chainAlias, FhevmChain memory chain) external {
        setFhevmChain(chainAlias, chain);
    }

    // [!endregion kmsGenerationAvoid]

    // [!region kmsGenerationDo]
    function test_DO_clearKmsGenerationOnAnotherChain_registers() public {
        FhevmChain memory foo = getFhevmChain("testnet", "sepolia");
        foo.chainId = 0xdeadbeef;
        foo.kmsGeneration = address(0); // DO: foo is not the canonical chain of `testnet`

        setFhevmChain("foo", foo);

        assertEq(getFhevmChain("testnet", "foo").chainId, 0xdeadbeef);
    }

    // [!endregion kmsGenerationDo]

    /// SKIPPED, to be added later (owner, 2026-12-08). The example expects no RPC URL for bnb_smart_chain_testnet,
    /// but a run whose `.env` gives one (BNB_SMART_CHAIN_TESTNET_RPC_URL) resolves the chain and nothing reverts.
    /// The example below stays as the doc quotes it (reference/chains/setFallbackToDefaultFhevmRpcUrls.json).
    function test_turnTheBuiltInRpcUrlsOff() public {
        vm.skip(true, "to be added later: depends on the run giving no BNB testnet RPC URL");
        turnTheBuiltInRpcUrlsOff();
    }

    // [!region fallback]
    function turnTheBuiltInRpcUrlsOff() public {
        // bnb_smart_chain_testnet has a built-in RPC URL, and the run gives none of its own.
        setFallbackToDefaultFhevmRpcUrls(false);

        vm.expectRevert();
        this.getFhevmChainExternally("testnet", "bnb_smart_chain_testnet");
    }

    function getFhevmChainExternally(string memory group, string memory chainAlias)
        external
        returns (FhevmChain memory)
    {
        return getFhevmChain(group, chainAlias);
    }

    // [!endregion fallback]
}
