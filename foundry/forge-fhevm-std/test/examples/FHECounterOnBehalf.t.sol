// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";

import {FHECounterOnBehalf} from "./contracts/FHECounterOnBehalf.sol";

/// Port of hardhat/v3/e2e/test/internal/TestACL.ts.
///
/// `InvalidSigner` is declared by the stack's InputVerifier, never imported here (golden rule); the
/// selector is computed from the signature the hardhat suite spells out for chai.
contract FHECounterOnBehalfTest is TestFhevm {
    bytes4 internal constant INVALID_SIGNER = bytes4(keccak256("InvalidSigner(address)"));

    FHECounterOnBehalf internal counter;
    address internal alice;
    uint256 internal aliceKey;
    address internal bob;
    uint256 internal bobKey;

    function setUp() public override {
        super.setUp();
        (alice, aliceKey) = makeAddrAndKey("alice");
        (bob, bobKey) = makeAddrAndKey("bob");
        counter = new FHECounterOnBehalf();
    }

    function _encryptOneForAlice(uint32 value) private returns (externalEuint32, bytes memory) {
        return encryptUint32(value, address(counter), alice);
    }

    /// hardhat: 'encrypted count should be uninitialized after deployment'
    function test_countIsUninitializedAfterDeployment() public view {
        assertEq(euint32.unwrap(counter.getCount()), bytes32(0));
    }

    /// hardhat: 'Alice increment the counter by 1 using Alice encrypted input'
    function test_aliceIncrementsWithHerOwnInput() public {
        assertEq(euint32.unwrap(counter.getCount()), bytes32(0));

        (externalEuint32 one, bytes memory proof) = _encryptOneForAlice(1);
        vm.prank(alice);
        counter.increment1(one, proof);

        assertEq(decrypt(counter.getCount(), address(counter), aliceKey), 1);
    }

    /// hardhat: 'Bob cannot increment the counter by 1 using Alice encrypted input'
    // [!region wrongSender]
    function test_bobCannotUseAlicesInput() public {
        assertEq(euint32.unwrap(counter.getCount()), bytes32(0));

        (externalEuint32 one, bytes memory proof) = _encryptOneForAlice(1);

        vm.expectPartialRevert(INVALID_SIGNER);
        vm.prank(bob);
        counter.increment1(one, proof);
    }

    // [!endregion wrongSender]

    /// hardhat: 'Bob successfully increments the counter by 1 using Alice encrypted input'
    function test_bobIncrementsOnAlicesBehalf() public {
        assertEq(euint32.unwrap(counter.getCount()), bytes32(0));

        (externalEuint32 one, bytes memory proof) = _encryptOneForAlice(1);
        vm.prank(bob);
        counter.increment2(alice, one, proof);

        euint32 count = counter.getCount();
        assertEq(decrypt(count, address(counter), aliceKey), 1);
        assertEq(decrypt(count, address(counter), bobKey), 1);
    }
}
