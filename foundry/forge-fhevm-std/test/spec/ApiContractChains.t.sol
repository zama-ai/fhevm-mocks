// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {DevnetChainsRegistry} from "../shared/DevnetChains.sol";
import {FHEVM_MAINNET_GROUP, FHEVM_TESTNET_GROUP, FHEVM_LOCAL_GROUP} from "../../pkg/src/StdFhevmChains.sol";
// Private test hooks (not public API): the tests that call `_fhevmPrivate.hasRpcUrlFor` (M-191, M-192, M-193,
// M-195) depend on today's code.
import {_fhevmPrivate} from "../../pkg/src/_private/FhevmVm.sol";

/// API contract cases ([C-11]): the chain table and the RPC options (API spec §3, §10, §11, §12.3). No fork:
/// no test here reaches a network.
contract ApiContractChainsTest is TestFhevm, DevnetChainsRegistry {
    uint256 internal constant SEPOLIA_CHAIN_ID = 11155111;
    string internal constant SENTINEL_RPC_URL = "http://api-contract-sentinel.invalid:8545";

    function extGetFhevmChain(string memory group, string memory chainAlias) external returns (FhevmChain memory) {
        return getFhevmChain(group, chainAlias);
    }

    // ----- §3.3: groups -----

    // M-183 — API spec: §3.3 INVARIANT (every table entry's `fhevmGroup` is one of the four groups)
    function testEveryTableEntryIsInOneOfTheFourGroups() public {
        FhevmChain[] memory all = fhevmChains();

        assertGt(all.length, 0, "the table has entries");
        for (uint256 i = 0; i < all.length; i++) {
            string memory group = all[i].fhevmGroup;
            assertTrue(
                _same(group, "mainnet") || _same(group, "testnet") || _same(group, "devnet") || _same(group, "local"),
                string.concat("entry ", all[i].chainAlias, " has group '", group, "'")
            );
        }
    }

    // M-184 — API spec: §3.3 (the four group constants)
    function testGroupConstantsHaveTheirDocumentedValues() public pure {
        assertEq(FHEVM_MAINNET_GROUP, "mainnet", "FHEVM_MAINNET_GROUP");
        assertEq(FHEVM_TESTNET_GROUP, "testnet", "FHEVM_TESTNET_GROUP");
        assertEq(FHEVM_LOCAL_GROUP, "local", "FHEVM_LOCAL_GROUP");
    }

    // ----- §3.4: lookups -----

    // M-185 — API spec: §3.4 `getFhevmChains`, `setDefaultFhevmGroup` doc (Sepolia: `testnet` and `devnet`)
    // devnet is not built in (fix proposal FP-9): its entries are registered first.
    function testGetFhevmChainsOfSepoliaListsTestnetAndDevnet() public {
        registerDevnetChains();
        FhevmChain[] memory matching = getFhevmChains(SEPOLIA_CHAIN_ID);

        assertGe(matching.length, 2, "Sepolia has at least two entries");
        bool testnet;
        bool devnet;
        for (uint256 i = 0; i < matching.length; i++) {
            if (_same(matching[i].fhevmGroup, "testnet")) testnet = true;
            if (_same(matching[i].fhevmGroup, "devnet")) devnet = true;
        }
        assertTrue(testnet, "a testnet entry for Sepolia");
        assertTrue(devnet, "a devnet entry for Sepolia");
    }

    // M-186 — API spec: §3.4 `getFhevmChains` (zero entries)
    function testGetFhevmChainsOfAnUnknownChainIdIsEmpty() public {
        assertEq(getFhevmChains(999999999).length, 0, "getFhevmChains(999999999)");
    }

    // M-186 — API spec: §3.4 `getFhevmChains` (zero entries)
    function testGetFhevmChainsOfChainIdZeroIsEmpty() public {
        assertEq(getFhevmChains(0).length, 0, "getFhevmChains(0)");
    }

    // M-187 — API spec: §3.4 `getFhevmChain(group, alias)`
    function testGetFhevmChainByGroupAndAliasReturnsEachTableEntry() public {
        FhevmChain[] memory all = fhevmChains();

        assertGt(all.length, 0, "the table has entries");
        for (uint256 i = 0; i < all.length; i++) {
            _assertSameAddresses(getFhevmChain(all[i].fhevmGroup, all[i].chainAlias), all[i]);
        }
    }

    // M-187 — API spec: §3.4 `getFhevmChain(group, chainId)`
    function testGetFhevmChainByGroupAndChainIdReturnsEachTableEntry() public {
        FhevmChain[] memory all = fhevmChains();

        assertGt(all.length, 0, "the table has entries");
        for (uint256 i = 0; i < all.length; i++) {
            _assertSameAddresses(getFhevmChain(all[i].fhevmGroup, all[i].chainId), all[i]);
        }
    }

    // M-188 — API spec: §3.4 `getFhevmChain(alias)` (uses `defaultFhevmGroup(alias)`)
    function testGetFhevmChainByAliasEqualsTheLookupWithTheDefaultGroup() public {
        FhevmChain[] memory all = fhevmChains();

        assertGt(all.length, 0, "the table has entries");
        for (uint256 i = 0; i < all.length; i++) {
            string memory chainAlias = all[i].chainAlias;
            FhevmChain memory byAlias = getFhevmChain(chainAlias);
            FhevmChain memory byDefaultGroup = getFhevmChain(defaultFhevmGroup(chainAlias), chainAlias);
            assertEq(
                keccak256(abi.encode(byAlias)),
                keccak256(abi.encode(byDefaultGroup)),
                string.concat("getFhevmChain(alias) for ", chainAlias)
            );
        }
    }

    // M-189 — API spec: §3.4 `setDefaultFhevmGroup`
    function testSetDefaultFhevmGroupOfSepoliaToDevnetIsFollowedByTheAliasLookup() public {
        registerDevnetChains();
        setDefaultFhevmGroup("sepolia", "devnet");

        assertEq(defaultFhevmGroup("sepolia"), "devnet", "defaultFhevmGroup(sepolia)");
        assertEq(getFhevmChain("sepolia").fhevmGroup, "devnet", "getFhevmChain(sepolia).fhevmGroup");
    }

    // ----- §3.4, §10, §11, §12.3: RPC URLs -----

    // M-191 — API spec: §3.4, §12.3 `hasRpcUrlFor` (PRIVATE HOOK: depends on today's code)
    // `sepolia` is declared in `foundry.toml` `[rpc_endpoints]` (conventions.md).
    function testSepoliaHasAConfiguredRpcUrlAndItsEntryANonEmptyOne() public {
        assertTrue(_fhevmPrivate.hasRpcUrlFor("sepolia"), "hasRpcUrlFor(sepolia)");
        assertGt(bytes(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia").rpcUrl).length, 0, "entry rpcUrl");
    }

    // M-192 — API spec: §3.4 (`getFhevmChain` falls back to a built-in default URL), §11
    // PRIVATE HOOK `hasRpcUrlFor`: depends on today's code. The aliases are found in the table: every entry
    // whose alias has no configured URL in this run.
    function testAnAliasWithNoConfiguredUrlGetsABuiltInDefaultUrl() public {
        FhevmChain[] memory all = fhevmChains();
        uint256 checked;

        for (uint256 i = 0; i < all.length; i++) {
            if (_fhevmPrivate.hasRpcUrlFor(all[i].chainAlias)) continue;
            FhevmChain memory entry = getFhevmChain(all[i].fhevmGroup, all[i].chainAlias);
            assertGt(bytes(entry.rpcUrl).length, 0, string.concat("fallback rpcUrl of ", all[i].chainAlias));
            checked++;
        }

        if (checked == 0) {
            vm.skip(true, "every table alias has a configured RPC URL in this run");
        }
    }

    // M-193 — API spec: §3.4 `setFallbackToDefaultFhevmRpcUrls`, §10 (empty RPC URL: rendered-message revert)
    // PRIVATE HOOK `hasRpcUrlFor`: depends on today's code.
    // IF the entry's `rpcUrl` is empty THEN `createSelectFork` reverts with non-empty data. What `getFhevmChain`
    // does with the fallback off is not stated: a revert of the lookup, or a non-empty URL, asserts nothing
    // (and `createSelectFork` is not called with a non-empty URL: a unit test reaches no network).
    function testWithoutTheFallbackAnEntryWithAnEmptyRpcUrlIsRefusedByCreateSelectFork() public {
        FhevmChain[] memory all = fhevmChains();
        uint256 candidates;

        setFallbackToDefaultFhevmRpcUrls(false);

        for (uint256 i = 0; i < all.length; i++) {
            if (_fhevmPrivate.hasRpcUrlFor(all[i].chainAlias)) continue;
            candidates++;

            (bool ok, bytes memory ret) =
                address(this).call(abi.encodeCall(this.extGetFhevmChain, (all[i].fhevmGroup, all[i].chainAlias)));
            if (!ok) continue;
            FhevmChain memory entry = abi.decode(ret, (FhevmChain));
            if (bytes(entry.rpcUrl).length != 0) continue;

            _assertCreateSelectForkRefused(entry, all[i].chainAlias);
        }

        if (candidates == 0) {
            vm.skip(true, "every table alias has a configured RPC URL in this run");
        }
    }

    // M-194 — API spec: §10 (empty RPC URL: rendered-message revert)
    function testCreateSelectForkOfAZeroInitializedChainIsRefused() public {
        FhevmChain memory empty;

        _assertCreateSelectForkRefused(empty, "zero-initialized FhevmChain");
    }

    // M-195 — API spec: §11 `<ALIAS>_RPC_URL`, §12.3 `hasRpcUrlFor` (PRIVATE HOOK: depends on today's code)
    // An alias with no `foundry.toml` URL. The alias is this test's own, so the `vm.setEnv` (which reaches the
    // suites forge runs in parallel) changes nothing for them.
    function testAliasRpcUrlVariableCountsAsAConfiguredUrl() public {
        assertFalse(_fhevmPrivate.hasRpcUrlFor("apicontractm195"), "before: no URL configured");

        vm.setEnv("APICONTRACTM195_RPC_URL", SENTINEL_RPC_URL);

        assertTrue(_fhevmPrivate.hasRpcUrlFor("apicontractm195"), "after: APICONTRACTM195_RPC_URL is set");
    }

    // M-195 — API spec: §11 (`foundry.toml` `[rpc_endpoints]` and `<ALIAS>_RPC_URL`); conventions.md: "a declared
    // alias wins over the environment". PRIVATE HOOK `hasRpcUrlFor`: depends on today's code.
    // This test does not set `SEPOLIA_RPC_URL` itself: a `vm.setEnv` would reach the fork suites running in
    // parallel. It runs when the run sets `SEPOLIA_RPC_URL` to a URL other than the declared one.
    function testDeclaredAliasWinsOverItsRpcUrlVariable() public {
        string memory fromEnv = vm.envOr("SEPOLIA_RPC_URL", string(""));
        if (bytes(fromEnv).length == 0) {
            vm.skip(true, "SEPOLIA_RPC_URL is not set in this run");
            return;
        }
        if (_same(fromEnv, vm.rpcUrl("sepolia"))) {
            vm.skip(true, "SEPOLIA_RPC_URL equals the URL foundry.toml declares for sepolia");
            return;
        }

        assertTrue(_fhevmPrivate.hasRpcUrlFor("sepolia"), "hasRpcUrlFor(sepolia)");
        assertFalse(
            _same(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia").rpcUrl, fromEnv),
            "the entry keeps the declared URL, not SEPOLIA_RPC_URL"
        );
    }

    // ----- §3.4: setFhevmChain -----

    // M-196 — API spec: §3.4 `setFhevmChain(string, FhevmChainData)`
    function testSetFhevmChainWithChainDataAddsAnEntryFoundByAliasAndByChainId() public {
        FhevmChainData memory data;
        data.fhevmGroup = FHEVM_TESTNET_GROUP;
        data.chainId = 987654321;
        data.rpcUrl = SENTINEL_RPC_URL;
        data.relayerUrl = "http://api-contract-relayer.invalid";
        data.acl = address(uint160(0xA11CE01));
        data.fhevmExecutor = address(uint160(0xA11CE02));
        data.inputVerifier = address(uint160(0xA11CE03));
        data.kmsVerifier = address(uint160(0xA11CE04));
        data.protocolConfig = address(uint160(0xA11CE05));
        // R-TOPO-CANONICAL-ONLY: a testnet entry off chain 11155111 has no KMSGeneration (FP-4).
        data.kmsGeneration = address(0);
        data.decryption = address(uint160(0xA11CE07));
        data.inputVerification = address(uint160(0xA11CE08));

        setFhevmChain("myalias", data);

        FhevmChain memory got = getFhevmChain(FHEVM_TESTNET_GROUP, "myalias");
        assertEq(got.rpcUrl, SENTINEL_RPC_URL, "rpcUrl of the argument");
        assertEq(got.chainId, data.chainId, "chainId");
        assertEq(got.acl, data.acl, "acl");
        assertEq(got.fhevmExecutor, data.fhevmExecutor, "fhevmExecutor");
        assertEq(got.kmsVerifier, data.kmsVerifier, "kmsVerifier");
        assertTrue(_listed(getFhevmChains(data.chainId), data.acl), "listed by getFhevmChains(chainId)");
    }

    // M-196 — API spec: §3.4 `setFhevmChain(string, FhevmChain)`
    function testSetFhevmChainWithChainAddsAnEntryFoundByAliasAndByChainId() public {
        FhevmChain memory chain;
        chain.fhevmGroup = FHEVM_TESTNET_GROUP;
        chain.chainId = 987654322;
        chain.chainAlias = "myalias";
        chain.rpcUrl = SENTINEL_RPC_URL;
        chain.relayerUrl = "http://api-contract-relayer.invalid";
        chain.acl = address(uint160(0xB0B01));
        chain.fhevmExecutor = address(uint160(0xB0B02));
        chain.inputVerifier = address(uint160(0xB0B03));
        chain.kmsVerifier = address(uint160(0xB0B04));
        chain.protocolConfig = address(uint160(0xB0B05));
        // R-TOPO-CANONICAL-ONLY: a testnet entry off chain 11155111 has no KMSGeneration (FP-4).
        chain.kmsGeneration = address(0);
        chain.decryption = address(uint160(0xB0B07));
        chain.inputVerification = address(uint160(0xB0B08));

        setFhevmChain("myalias", chain);

        FhevmChain memory got = getFhevmChain(FHEVM_TESTNET_GROUP, "myalias");
        assertEq(got.rpcUrl, SENTINEL_RPC_URL, "rpcUrl of the argument");
        assertEq(got.chainId, chain.chainId, "chainId");
        _assertSameAddresses(got, chain);
        assertTrue(_listed(getFhevmChains(chain.chainId), chain.acl), "listed by getFhevmChains(chainId)");
    }

    // M-197 — API spec: §3.4 `setFhevmChain` (sets the entry of the alias, priority to the argument's `rpcUrl`)
    function testSetFhevmChainOnABuiltInAliasReplacesTheEntryAndItsRpcUrl() public {
        FhevmChain memory replacement = getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia");
        address newAcl = address(uint160(0xC0FFEE01));
        assertTrue(replacement.acl != newAcl, "precondition: the replacement differs from the built-in entry");
        replacement.acl = newAcl;
        replacement.rpcUrl = SENTINEL_RPC_URL;

        setFhevmChain("sepolia", replacement);

        FhevmChain memory got = getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia");
        assertEq(got.acl, newAcl, "the built-in entry is replaced");
        assertEq(got.rpcUrl, SENTINEL_RPC_URL, "priority to the argument's rpcUrl");
    }

    // ----- helpers -----

    function _same(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }

    function _listed(FhevmChain[] memory entries, address acl) internal pure returns (bool) {
        for (uint256 i = 0; i < entries.length; i++) {
            if (entries[i].acl == acl) return true;
        }
        return false;
    }

    function _assertSameAddresses(FhevmChain memory got, FhevmChain memory expected) internal pure {
        string memory which = string.concat(expected.fhevmGroup, "/", expected.chainAlias);
        assertEq(got.acl, expected.acl, string.concat(which, ": acl"));
        assertEq(got.fhevmExecutor, expected.fhevmExecutor, string.concat(which, ": fhevmExecutor"));
        assertEq(got.inputVerifier, expected.inputVerifier, string.concat(which, ": inputVerifier"));
        assertEq(got.kmsVerifier, expected.kmsVerifier, string.concat(which, ": kmsVerifier"));
        assertEq(got.protocolConfig, expected.protocolConfig, string.concat(which, ": protocolConfig"));
        assertEq(got.kmsGeneration, expected.kmsGeneration, string.concat(which, ": kmsGeneration"));
        assertEq(got.decryption, expected.decryption, string.concat(which, ": decryption"));
        assertEq(got.inputVerification, expected.inputVerification, string.concat(which, ": inputVerification"));
    }

    /// A revert with non-empty error data.
    function _assertCreateSelectForkRefused(FhevmChain memory chain, string memory what) internal {
        try fhevm.createSelectFork(chain) returns (uint256) {
            assertTrue(false, string.concat("createSelectFork returned for ", what));
        } catch (bytes memory data) {
            assertGt(data.length, 0, string.concat("empty error data for ", what));
        }
    }
}
