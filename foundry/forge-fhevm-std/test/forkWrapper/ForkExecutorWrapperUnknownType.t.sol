// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {ForkExecutorWrapper} from "../../pkg/src/_private/ForkExecutorWrapper.sol";

/// The chain's executor, reduced to one answer: every operation returns `HANDLE`.
contract StubExecutor {
    bytes32 internal immutable HANDLE;

    constructor(bytes32 handle) {
        HANDLE = handle;
    }

    fallback(bytes calldata) external returns (bytes memory) {
        return abi.encode(HANDLE);
    }
}

/// The arithmetic, reduced to a count of the records the wrapper asks for.
contract CountingArithmetic {
    uint256 public records;

    fallback() external {
        records++;
    }
}

/// A NEWER PROTOCOL CAN ADD AN FHE TYPE. The wrapper passes what it does not know to the chain's code untouched
/// (its contract doc), so a type id beyond this release's `FheType` must not make it revert: the operation returns
/// the chain's handle, and the wrapper records nothing for it (reading it later fails by name). Its twin, a type
/// this release knows, is recorded.
contract ForkExecutorWrapperUnknownTypeTest is Test {
    /// @dev A type id no release of `FheType` has today (it ends at 83).
    uint8 internal constant UNKNOWN_TYPE = 200;
    /// @dev `Uint64`.
    uint8 internal constant KNOWN_TYPE = 5;

    CountingArithmetic internal arithmetic;

    function _wrapperReturning(uint8 typeByte) internal returns (address wrapper, bytes32 handle) {
        handle = bytes32(uint256(0xabcdef) << 16) | bytes32(uint256(typeByte) << 8);
        arithmetic = new CountingArithmetic();
        wrapper = address(new ForkExecutorWrapper(address(new StubExecutor(handle)), address(arithmetic)));
    }

    function _call(address wrapper, bytes memory data) internal returns (bytes32) {
        (bool ok, bytes memory answer) = wrapper.call(data);
        assertTrue(ok, "the wrapper reverted on a type this release does not know");
        return abi.decode(answer, (bytes32));
    }

    function test_aTypeIdThisReleaseDoesNotKnowGoesThroughUnrecorded() public {
        (address wrapper, bytes32 handle) = _wrapperReturning(UNKNOWN_TYPE);
        assertEq(_call(wrapper, abi.encodeWithSignature("trivialEncrypt(uint256,uint8)", 7, UNKNOWN_TYPE)), handle);
        assertEq(_call(wrapper, abi.encodeWithSignature("fheRand(uint8)", UNKNOWN_TYPE)), handle);
        assertEq(_call(wrapper, abi.encodeWithSignature("fheRandBounded(uint256,uint8)", 8, UNKNOWN_TYPE)), handle);
        bytes32[] memory values = new bytes32[](2);
        values[0] = handle;
        values[1] = handle;
        assertEq(_call(wrapper, abi.encodeWithSignature("fheSum(bytes32[],uint8)", values, UNKNOWN_TYPE)), handle);
        assertEq(
            _call(
                wrapper,
                abi.encodeWithSignature(
                    "verifyInput(bytes32,address,bytes,uint8)", handle, address(1), "", UNKNOWN_TYPE
                )
            ),
            handle
        );
        assertEq(arithmetic.records(), 0, "a value of an unknown type was recorded");
    }

    /// `cast` records nothing when either side is a type this release does not know: each side alone.
    function test_aCastToATypeThisReleaseDoesNotKnowGoesThroughUnrecorded() public {
        (address wrapper, bytes32 known) = _wrapperReturning(KNOWN_TYPE);
        _call(wrapper, abi.encodeWithSignature("cast(bytes32,uint8)", known, UNKNOWN_TYPE));
        assertEq(arithmetic.records(), 0, "a cast to an unknown type was recorded");
    }

    function test_aCastFromATypeThisReleaseDoesNotKnowGoesThroughUnrecorded() public {
        (address wrapper, bytes32 unknown) = _wrapperReturning(UNKNOWN_TYPE);
        _call(wrapper, abi.encodeWithSignature("cast(bytes32,uint8)", unknown, KNOWN_TYPE));
        assertEq(arithmetic.records(), 0, "a cast from an unknown type was recorded");
    }

    function test_anOperandOfATypeThisReleaseDoesNotKnowGoesThroughUnrecorded() public {
        (address wrapper, bytes32 handle) = _wrapperReturning(UNKNOWN_TYPE);
        assertEq(
            _call(wrapper, abi.encodeWithSignature("fheAdd(bytes32,bytes32,bytes1)", handle, handle, bytes1(0))), handle
        );
        assertEq(_call(wrapper, abi.encodeWithSignature("fheNot(bytes32)", handle)), handle);
        assertEq(
            _call(wrapper, abi.encodeWithSignature("fheIfThenElse(bytes32,bytes32,bytes32)", handle, handle, handle)),
            handle
        );
        bytes32[] memory values = new bytes32[](1);
        values[0] = handle;
        assertEq(
            _call(wrapper, abi.encodeWithSignature("fheIsIn(bytes32,bytes32[],uint8)", handle, values, UNKNOWN_TYPE)),
            handle
        );
        assertEq(
            _call(
                wrapper,
                abi.encodeWithSignature(
                    "fheMulDiv(bytes32,bytes32,bytes32,bytes1)", handle, handle, bytes32(uint256(3)), bytes1(0x01)
                )
            ),
            handle
        );
        assertEq(arithmetic.records(), 0, "an operation on an unknown type was recorded");
    }

    /// The twin: the same calls on a type this release knows are recorded, one record each.
    function test_aTypeThisReleaseKnowsIsRecorded() public {
        (address wrapper, bytes32 handle) = _wrapperReturning(KNOWN_TYPE);
        _call(wrapper, abi.encodeWithSignature("trivialEncrypt(uint256,uint8)", 7, KNOWN_TYPE));
        _call(wrapper, abi.encodeWithSignature("fheAdd(bytes32,bytes32,bytes1)", handle, handle, bytes1(0)));
        _call(wrapper, abi.encodeWithSignature("fheNot(bytes32)", handle));
        assertEq(arithmetic.records(), 3, "a known type was not recorded");
    }
}
