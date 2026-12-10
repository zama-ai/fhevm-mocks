// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {externalEuint8, externalEuint32} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {IFHEVMExecutor} from "../../../pkg/src/interfaces/IFHEVMExecutor.sol";
import {HostErrors} from "../contracts/HostErrors.sol";

/// @notice The examples of the errors of `IFHEVMExecutor`: quoted from their regions.
contract FhevmExecutorErrorsExample is TestFhevm {
    HostErrors internal probe;
    HostErrors internal other;
    address internal alice;

    function setUp() public override {
        super.setUp();
        probe = new HostErrors();
        other = new HostErrors();
        alice = makeAddr("alice");
        (externalEuint32 v, bytes memory proof) = encryptUint32(42, address(other), alice);
        vm.prank(alice);
        other.store(v, proof);
    }

    // [!region aclNotAllowed]
    function test_operateOnAValueOfAnotherContract() public {
        // `other` stored the value and allowed only itself: `probe` cannot use it as an operand.
        vm.expectRevert(abi.encodeWithSelector(IFHEVMExecutor.ACLNotAllowed.selector, other.stored(), address(probe)));
        probe.addStoredOf(other);
    }

    // [!endregion aclNotAllowed]

    // [!region divisionByZero]
    function test_divideByTheScalarZero() public {
        vm.expectRevert(IFHEVMExecutor.DivisionByZero.selector);
        probe.divByZero();
    }

    // [!endregion divisionByZero]

    // [!region notPowerOfTwo]
    function test_drawARandomValueBelowABoundThatIsNotAPowerOfTwo() public {
        // `FHE.randEuint8(3)`: the bound must be a power of two.
        vm.expectRevert(IFHEVMExecutor.NotPowerOfTwo.selector);
        probe.randNotPowerOfTwo();
    }

    // [!endregion notPowerOfTwo]

    // [!region invalidType]
    function test_readAnEuint32InputAsAnEuint8() public {
        (externalEuint32 value, bytes memory proof) = encryptUint32(42, address(probe), alice);

        // The handle of an euint32, wrapped as an externalEuint8.
        vm.expectRevert(IFHEVMExecutor.InvalidType.selector);
        vm.prank(alice);
        probe.fromExternalWrongType(externalEuint8.wrap(externalEuint32.unwrap(value)), proof);
    }

    // [!endregion invalidType]

    // [!region incompatibleTypes]
    function test_addValuesOfTwoTypes() public {
        address executor = fhevm.protocol().executor;

        // An euint32 plus an euint64, sent straight to the executor.
        vm.expectRevert(IFHEVMExecutor.IncompatibleTypes.selector);
        probe.addMixedTypesDirectly(executor);
    }

    // [!endregion incompatibleTypes]
}
