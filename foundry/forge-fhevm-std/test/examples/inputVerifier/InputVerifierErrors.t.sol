// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {IInputVerifier} from "../../../pkg/src/interfaces/IInputVerifier.sol";
import {PublicVault} from "../contracts/PublicVault.sol";
import {HostErrors} from "../contracts/HostErrors.sol";

/// @notice The examples of the errors of `IInputVerifier`: quoted from their regions. Each test hands the vault an
///         encrypted value that `FHE.fromExternal` refuses, and catches the revert of the `InputVerifier`.
contract InputVerifierErrorsExample is TestFhevm {
    PublicVault internal vault;
    address internal alice;
    address internal bob;

    function setUp() public override {
        super.setUp();
        vault = new PublicVault();
        alice = makeAddr("alice");
        bob = makeAddr("bob");
    }

    // [!region invalidSigner]
    function test_sendAValueEncryptedForAnotherUser() public {
        (externalEuint32 value, bytes memory proof) = encryptUint32(42, address(vault), alice);

        // The proof is signed for alice: sent by bob, it recovers a signer that is not a coprocessor.
        // The recovered address depends on the digest, so the test matches the selector only.
        vm.expectPartialRevert(IInputVerifier.InvalidSigner.selector);
        vm.prank(bob);
        vault.storeSecret(value, proof);
    }

    // [!endregion invalidSigner]

    // [!region invalidChainId]
    function test_sendAValueEncryptedOnAnotherChain() public {
        (externalEuint32 value, bytes memory proof) = encryptUint32(42, address(vault), alice);

        // The handle carries the chain id it was encrypted on.
        vm.chainId(block.chainid + 1);
        vm.expectRevert(IInputVerifier.InvalidChainId.selector);
        vm.prank(alice);
        vault.storeSecret(value, proof);
    }

    // [!endregion invalidChainId]

    // [!region invalidInputHandle]
    function test_sendAValueWithTheProofOfAnotherValue() public {
        (externalEuint32 value,) = encryptUint32(42, address(vault), alice);
        (, bytes memory otherProof) = encryptUint32(7, address(vault), alice);

        // otherProof is valid, but holds the handle of 7, not the handle of 42.
        vm.expectRevert(IInputVerifier.InvalidInputHandle.selector);
        vm.prank(alice);
        vault.storeSecret(value, otherProof);
    }

    // [!endregion invalidInputHandle]

    // [!region invalidIndex]
    function test_sendTheSecondValueWithTheProofOfASingleValue() public {
        EncryptedInput memory input = encryptValues(tvUint32(1), tvUint32(2), address(vault), alice);
        (, bytes memory singleProof) = encryptUint32(7, address(vault), alice);

        // The second value has index 1; singleProof holds one handle, at index 0.
        vm.expectRevert(IInputVerifier.InvalidIndex.selector);
        vm.prank(alice);
        vault.storeSecret(input.externalEuint32At(1), singleProof);
    }

    // [!endregion invalidIndex]

    // [!region deserializingInputProofFail]
    function test_sendAValueWithATruncatedProof() public {
        (externalEuint32 value, bytes memory proof) = encryptUint32(42, address(vault), alice);

        // Keep the header and the handle, drop the signatures the header announces.
        assembly {
            mstore(proof, 34)
        }
        vm.expectRevert(IInputVerifier.DeserializingInputProofFail.selector);
        vm.prank(alice);
        vault.storeSecret(value, proof);
    }

    // [!endregion deserializingInputProofFail]

    // [!region emptyInputProof]
    function test_verifyAnInputWithAnEmptyProof() public {
        HostErrors dApp = new HostErrors();
        (externalEuint32 value,) = encryptUint32(42, address(dApp), alice);
        address executor = fhevm.protocol().executor;

        // `FHE.fromExternal` skips the verifier on an empty proof; a dApp that calls the executor does not.
        vm.expectRevert(IInputVerifier.EmptyInputProof.selector);
        vm.prank(alice);
        dApp.verifyInputDirectly(executor, externalEuint32.unwrap(value), "");
    }

    // [!endregion emptyInputProof]
}
