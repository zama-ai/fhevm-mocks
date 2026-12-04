// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IACL} from "../../../pkg/src/interfaces/IACL.sol";
import {HostErrors} from "../contracts/HostErrors.sol";

/// @notice The examples of the errors of `IACL`: quoted from their regions. `probe` delegates the user
///         decryption of the values of `other` to `bob`.
contract AclErrorsExample is TestFhevm {
    HostErrors internal probe;
    HostErrors internal other;
    address internal alice;
    address internal bob;

    function setUp() public override {
        super.setUp();
        probe = new HostErrors();
        other = new HostErrors();
        alice = makeAddr("alice");
        bob = makeAddr("bob");
        (externalEuint32 v, bytes memory proof) = encryptUint32(42, address(other), alice);
        vm.prank(alice);
        other.store(v, proof);
    }

    // [!region senderNotAllowed]
    function test_allowAValueOfAnotherContract() public {
        vm.expectRevert(abi.encodeWithSelector(IACL.SenderNotAllowed.selector, address(probe)));
        probe.allowStoredOf(other, bob);
    }

    // [!endregion senderNotAllowed]

    // [!region senderCannotBeContractAddress]
    function test_delegateForTheCallingContract() public {
        vm.expectRevert(abi.encodeWithSelector(IACL.SenderCannotBeContractAddress.selector, address(probe)));
        probe.delegate(bob, address(probe), uint64(block.timestamp + 1 days));
    }

    // [!endregion senderCannotBeContractAddress]

    // [!region delegateCannotBeContractAddress]
    function test_delegateToTheContractItself() public {
        vm.expectRevert(abi.encodeWithSelector(IACL.DelegateCannotBeContractAddress.selector, address(other)));
        probe.delegate(address(other), address(other), uint64(block.timestamp + 1 days));
    }

    // [!endregion delegateCannotBeContractAddress]

    // [!region senderCannotBeDelegate]
    function test_delegateToTheCallingContract() public {
        vm.expectRevert(abi.encodeWithSelector(IACL.SenderCannotBeDelegate.selector, address(probe)));
        probe.delegate(address(probe), address(other), uint64(block.timestamp + 1 days));
    }

    // [!endregion senderCannotBeDelegate]

    // [!region delegateCannotBeWildcard]
    function test_delegateToTheWildcard() public {
        address wildcard = address(type(uint160).max);
        vm.expectRevert(abi.encodeWithSelector(IACL.DelegateCannotBeWildcard.selector, wildcard));
        probe.delegate(wildcard, address(other), uint64(block.timestamp + 1 days));
    }

    // [!endregion delegateCannotBeWildcard]

    // [!region expirationDateInThePast]
    function test_delegateUntilADateInThePast() public {
        vm.warp(1_000_000);
        vm.expectRevert(IACL.ExpirationDateInThePast.selector);
        probe.delegate(bob, address(other), uint64(block.timestamp - 1));
    }

    // [!endregion expirationDateInThePast]

    // [!region alreadyDelegatedOrRevokedInSameBlock]
    function test_delegateTwiceInOneBlock() public {
        probe.delegate(bob, address(other), uint64(block.timestamp + 1 days));

        vm.expectRevert(
            abi.encodeWithSelector(
                IACL.AlreadyDelegatedOrRevokedInSameBlock.selector, address(probe), bob, address(other), block.number
            )
        );
        probe.delegate(bob, address(other), uint64(block.timestamp + 2 days));
    }

    // [!endregion alreadyDelegatedOrRevokedInSameBlock]

    // [!region expirationDateAlreadySetToSameValue]
    function test_delegateAgainUntilTheSameDate() public {
        uint64 expirationDate = uint64(block.timestamp + 1 days);
        probe.delegate(bob, address(other), expirationDate);
        vm.roll(block.number + 1);

        vm.expectRevert(
            abi.encodeWithSelector(
                IACL.ExpirationDateAlreadySetToSameValue.selector, address(probe), bob, address(other), expirationDate
            )
        );
        probe.delegate(bob, address(other), expirationDate);
    }

    // [!endregion expirationDateAlreadySetToSameValue]

    // [!region notDelegatedYet]
    function test_revokeADelegationThatDoesNotExist() public {
        vm.expectRevert(abi.encodeWithSelector(IACL.NotDelegatedYet.selector, address(probe), bob, address(other)));
        probe.revoke(bob, address(other));
    }

    // [!endregion notDelegatedYet]

    // [!region delegatedForUserDecryption]
    function test_delegationEmitsDelegatedForUserDecryption() public {
        uint64 expirationDate = uint64(block.timestamp + 1 days);

        // The first delegation of the triple: counter 1, no previous expiration date.
        vm.expectEmit(address(fhevm.protocol().acl));
        emit IACL.DelegatedForUserDecryption(address(probe), bob, address(other), 1, 0, expirationDate);
        probe.delegate(bob, address(other), expirationDate);
    }

    // [!endregion delegatedForUserDecryption]

    // [!region revokedDelegationForUserDecryption]
    function test_revocationEmitsRevokedDelegationForUserDecryption() public {
        uint64 expirationDate = uint64(block.timestamp + 1 days);
        probe.delegate(bob, address(other), expirationDate);
        vm.roll(block.number + 1);

        // The revocation is the second change of the triple: counter 2.
        vm.expectEmit(address(fhevm.protocol().acl));
        emit IACL.RevokedDelegationForUserDecryption(address(probe), bob, address(other), 2, expirationDate);
        probe.revoke(bob, address(other));
    }

    // [!endregion revokedDelegationForUserDecryption]
}
