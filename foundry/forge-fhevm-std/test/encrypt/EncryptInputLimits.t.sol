// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {StdFhevm, EncryptedInput, TypedValue} from "../../pkg/src/StdFhevm.sol";
import {Vault} from "./Vault.sol";

/// THE LIMITS OF ONE INPUT, as a real client has them: at most 254 values, and at most 2048 encrypted
/// bits, an `ebool` counting as 2 and every other type as its width. The relayer SDK refuses a larger
/// input, so a test that encrypts one would pass against an input no client can send.
contract EncryptInputLimitsTest is Test, StdFhevm {
    Vault internal vault;
    address internal alice;

    function setUp() public {
        vault = new Vault();
        alice = makeAddr("alice");
    }

    /// Eight `euint256` are exactly 2048 bits: the largest input there is.
    function test_2048BitsIsTheLimit() public {
        EncryptedInput memory input = this.encryptBatch(_uint256s(8), address(vault), alice);

        assertEq(input.length(), 8);
    }

    /// One `ebool` more is 2050 bits: the input is refused, with its size.
    function test_moreThan2048BitsReverts() public {
        TypedValue[] memory batch = new TypedValue[](9);
        for (uint256 i = 0; i < 8; i++) {
            batch[i] = tvUint256(i);
        }
        batch[8] = tvBool(true);

        vm.expectRevert(abi.encodeWithSignature("TooManyBits(uint256)", 2050));
        this.encryptBatch(batch, address(vault), alice);
    }

    /// An `ebool` counts as 2 bits, not 1: seven `euint256` and 128 `ebool` are 1792 + 256 = 2048 bits.
    function test_anEboolCountsAsTwoBits() public {
        TypedValue[] memory batch = new TypedValue[](135);
        for (uint256 i = 0; i < 7; i++) {
            batch[i] = tvUint256(i);
        }
        for (uint256 i = 7; i < 135; i++) {
            batch[i] = tvBool(true);
        }
        assertEq(this.encryptBatch(batch, address(vault), alice).length(), 135);

        TypedValue[] memory oneMore = new TypedValue[](136);
        for (uint256 i = 0; i < 135; i++) {
            oneMore[i] = batch[i];
        }
        oneMore[135] = tvBool(false);

        vm.expectRevert(abi.encodeWithSignature("TooManyBits(uint256)", 2050));
        this.encryptBatch(oneMore, address(vault), alice);
    }

    /// The `bytes` form has the same limit: nine `euint256`, written as type ids, are 2304 bits.
    function test_theBytesFormHasTheSameLimit() public {
        bytes memory pairs;
        for (uint256 i = 0; i < 9; i++) {
            pairs = abi.encodePacked(pairs, abi.encode(uint8(8), uint256(i)));
        }

        vm.expectRevert(abi.encodeWithSignature("TooManyBits(uint256)", 2304));
        this.encryptPairs(pairs, address(vault), alice);
    }

    /// 254 values is the most an input holds; 255 is refused, with its count.
    function test_moreThan254ValuesReverts() public {
        TypedValue[] memory batch = new TypedValue[](255);
        for (uint256 i = 0; i < 255; i++) {
            batch[i] = tvUint8(uint8(i));
        }
        vm.expectRevert(abi.encodeWithSignature("TooManyInputs(uint256)", 255));
        this.encryptBatch(batch, address(vault), alice);

        TypedValue[] memory most = new TypedValue[](254);
        for (uint256 i = 0; i < 254; i++) {
            most[i] = tvUint8(uint8(i));
        }
        assertEq(this.encryptBatch(most, address(vault), alice).length(), 254);
    }

    function _uint256s(uint256 count) private pure returns (TypedValue[] memory batch) {
        batch = new TypedValue[](count);
        for (uint256 i = 0; i < count; i++) {
            batch[i] = tvUint256(i);
        }
    }

    /// External so that `vm.expectRevert` has a call frame to catch.
    function encryptBatch(TypedValue[] memory batch, address contractAddress, address userAddress)
        external
        returns (EncryptedInput memory)
    {
        return encryptValues(batch, contractAddress, userAddress);
    }

    /// External so that `vm.expectRevert` has a call frame to catch.
    function encryptPairs(bytes memory pairs, address contractAddress, address userAddress)
        external
        returns (EncryptedInput memory)
    {
        return encryptValues(pairs, contractAddress, userAddress);
    }
}
