// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";

/**
 * @notice "Missing from the table" read as "no FHEVM": the pattern to avoid.
 *
 *         THE PROBLEM. A helper that picks `cleartextChain` whenever the table has no stack for a chain id switches
 *         stack without any error when a later version of the library lists the chain: the test then runs the real
 *         stack, not the cleartext one. Registering the stack of `foo` with `setFhevmChain` mid-test plays the part
 *         of that upgrade.
 *
 *         DO: name the chains that run no FHEVM, and let `getFhevmChain` revert on any other chain.
 *
 *         No network: the helpers pick a chain description and fork nothing. `FOO_RPC_URL` only gives the alias
 *         `foo` a URL, which `cleartextChain` and `getFhevmChain` require.
 */
contract NoFhevmChainsExample is TestFhevm {
    uint256 internal constant FOO_CHAIN_ID = 0xdeadbeef;

    function setUp() public override {
        super.setUp();
        vm.setEnv("FOO_RPC_URL", "http://127.0.0.1:1"); // never reached: nothing forks
    }

    // [!region avoidHelper]
    /// AVOID: when a later version lists the chain, the test changes stack without any error.
    function _chainOfAvoid(uint256 chainId, string memory chainAlias) internal returns (FhevmChain memory) {
        FhevmChain[] memory stacks = getFhevmChains(chainId);
        return stacks.length == 0 ? cleartextChain(chainAlias) : stacks[0];
    }

    // [!endregion avoidHelper]

    // [!region doHelper]
    /// DO: the chains that run no FHEVM, named one by one. Any other chain goes through `getFhevmChain`.
    function _chainOf(string memory chainAlias) internal returns (FhevmChain memory) {
        bytes32 a = keccak256(bytes(chainAlias));
        if (a == keccak256("arbitrum") || a == keccak256("base")) return cleartextChain(chainAlias);
        return getFhevmChain(chainAlias); // reverts on an FHEVM chain that the table does not list
    }

    // [!endregion doHelper]

    function chainOfExternally(string memory chainAlias) external returns (FhevmChain memory) {
        return _chainOf(chainAlias);
    }

    /// The stack of `foo`, as a later version of the table would list it.
    function _registerFoo() internal {
        setFhevmChain(
            "foo",
            FhevmChainData({
                fhevmGroup: "mainnet",
                chainId: FOO_CHAIN_ID,
                rpcUrl: "",
                relayerUrl: "",
                acl: address(0xF001),
                fhevmExecutor: address(0xF002),
                inputVerifier: address(0xF003),
                kmsVerifier: address(0xF004),
                protocolConfig: address(0xF005),
                kmsGeneration: address(0), // foo is not the canonical chain of `mainnet`
                decryption: address(0xF006),
                inputVerification: address(0xF007)
            })
        );
    }

    // [!region avoidSwitch]
    /// AVOID: the same helper picks the cleartext stack, then the stack of foo once the table lists foo.
    function test_AVOID_missingFromTheTableReadAsNoFhevm_switchesStackSilently() public {
        FhevmChain memory before = _chainOfAvoid(FOO_CHAIN_ID, "foo");
        assertEq(before.fhevmGroup, "local"); // the cleartext stack

        _registerFoo(); // plays the part of the upgrade that lists foo

        FhevmChain memory afterUpgrade = _chainOfAvoid(FOO_CHAIN_ID, "foo");
        assertEq(afterUpgrade.fhevmGroup, "mainnet"); // the stack of foo: no error, another stack
        assertNotEq(afterUpgrade.acl, before.acl);
    }

    // [!endregion avoidSwitch]

    // [!region doReverts]
    /// DO: on a chain that the helper does not name and that the table does not list, the helper reverts.
    function test_DO_namedNoFhevmChains_revertOnAChainMissingFromTheTable() public {
        vm.expectRevert(
            bytes('StdFhevmChains getFhevmChain(string): Chain with alias "foo" not found in any FHEVM group.')
        );
        this.chainOfExternally("foo");
    }

    // [!endregion doReverts]

    /// DO: once the stack of foo is registered, or a later version lists foo, the helper returns that stack.
    function test_DO_namedNoFhevmChains_returnTheRegisteredStack() public {
        _registerFoo();

        FhevmChain memory foo = _chainOf("foo");
        assertEq(foo.fhevmGroup, "mainnet");
        assertEq(foo.chainId, FOO_CHAIN_ID);
        assertEq(foo.acl, address(0xF001));
    }
}
