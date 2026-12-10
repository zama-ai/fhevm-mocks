// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {AddOneEthereum} from "../examples/chains/ZamaConfigUnknownChain.t.sol";

/**
 * @notice `vm.chainId(31337)` on a fork, to satisfy `ZamaConfig`: the contract gets the addresses that `ZamaConfig`
 *         gives chain 31337, not the stack of the forked chain. The trap shows only on a real fork: in memory, the
 *         stack of the run is the 31337 stack. Any forked chain shows it; BNB Smart Chain mainnet is one.
 *
 *          BNB_SMART_CHAIN_RPC_URL=https://bsc-rpc.publicnode.com ./forge-test.sh --match-contract BnbMainnetZamaConfigTest
 */
contract BnbMainnetZamaConfigTest is TestFhevm {
    FhevmChain internal bnb;
    bool internal forked;

    function setUp() public override {
        if (!ForkBlocks.enabled("bnb_smart_chain")) return; // offline, the tests skip
        bnb = ForkBlocks.withPrivateRpc(getFhevmChain("mainnet", "bnb_smart_chain"), "bnb_smart_chain");
        fhevm.createSelectFork(bnb, ForkBlocks.pinnedOrRecent(bnb.rpcUrl, "BNB_SMART_CHAIN_FORK_BLOCK"));
        forked = true;
    }

    /// AVOID: `vm.chainId(31337)` satisfies `ZamaConfig`, but the contract gets the addresses of the local stack,
    /// not the stack of BNB Smart Chain mainnet that the fork runs.
    function test_AVOID_chainId31337_givesTheContractTheLocalStack() public {
        vm.skip(!forked);

        vm.chainId(31337); // AVOID
        AddOneEthereum addOne = new AddOneEthereum();

        assertNotEq(getFhevmCoprocessorConfigOf(address(addOne)).acl, bnb.acl, "not the ACL of the chain");
        assertEq(getFhevmCoprocessorConfigOf(address(addOne)).acl, 0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D);
    }
}
