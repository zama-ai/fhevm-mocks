// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FhevmProtocolConfig} from "../../../pkg/src/IFhevm.sol";
import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {EncryptedValues} from "../contracts/EncryptedValues.sol";

/// @notice The examples of the `fhevm` cheatcodes on the in-memory stack: quoted from their regions. No network.
contract FhevmInMemoryExample is TestFhevm {
    EncryptedValues internal values;

    function setUp() public override {
        super.setUp();
        values = new EncryptedValues();
        values.store(makeAddr("alice"));
    }

    // [!region notForked]
    function test_theInMemoryStackIsNoFork() public view {
        // No fork yet: the test runs on the in-memory stack.
        assertFalse(fhevm.isForked());
    }

    // [!endregion notForked]

    // [!region protocol]
    function test_theContractUsesTheFhevmContractsOfTheTest() public view {
        FhevmProtocolConfig memory config = fhevm.protocol();

        // EncryptedValues stored the addresses of its FHEVM contracts in its constructor: the same three addresses.
        assertEq(getCoprocessorConfig(address(values)).ACLAddress, config.acl);
        assertEq(getCoprocessorConfig(address(values)).CoprocessorAddress, config.executor);
        assertEq(getCoprocessorConfig(address(values)).KMSVerifierAddress, config.kmsVerifier);
    }

    // [!endregion protocol]

    // [!region hasProtocol]
    function test_theInMemoryStackIsKnownFromTheStart() public view {
        // TestFhevm deployed the in-memory stack in its constructor: the test knows its FHEVM contracts.
        assertTrue(fhevm.hasProtocol());
        assertTrue(fhevm.protocol().acl != address(0));
    }

    // [!endregion hasProtocol]

    // [!region snapshots]
    function test_revertToASnapshot() public {
        uint256 snapshot = fhevm.snapshotState();

        values.addToUint32(10);
        assertEq(plaintextOf(values.eUint32()), 42);

        // Back to the state of the snapshot: the addition never happened.
        assertTrue(fhevm.revertToState(snapshot));
        assertEq(plaintextOf(values.eUint32()), 32);
    }

    // [!endregion snapshots]

    // [!region anvilMirror]
    function test_turnTheAnvilMirrorOff() public {
        assertTrue(fhevm.anvilMirror(), "on by default");

        // A stack that the library deploys on an anvil fork now stays in the fork, and the node is left untouched.
        fhevm.setAnvilMirror(false);
        assertFalse(fhevm.anvilMirror());
    }

    // [!endregion anvilMirror]
}
