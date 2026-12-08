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
        for (uint8 i = 0; i < 255; i++) {
            batch[i] = tvUint8(i);
        }
        vm.expectRevert(abi.encodeWithSignature("TooManyInputs(uint256)", 255));
        this.encryptBatch(batch, address(vault), alice);

        TypedValue[] memory most = new TypedValue[](254);
        for (uint8 i = 0; i < 254; i++) {
            most[i] = tvUint8(i);
        }
        assertEq(this.encryptBatch(most, address(vault), alice).length(), 254);
    }

    /// An input of no value is refused: an input holds 1 to 254 values.
    function test_anInputOfNoValueReverts() public {
        vm.expectRevert(bytes("StdFhevm: no value to encrypt"));
        this.encryptBatch(new TypedValue[](0), address(vault), alice);
    }

    /// The `bytes` form refuses an input of no value too.
    function test_theBytesFormRefusesAnInputOfNoValue() public {
        vm.expectRevert(abi.encodeWithSignature("MalformedTypeValuePairs(uint256)", 0));
        this.encryptPairs("", address(vault), alice);
    }

    /// THE FIRST BYTE OF AN INPUT PROOF IS NEVER 0. It is the number of values, 1 to 254. An executor of
    /// the next generation (zama-ai/fhevm `PaddedInputter`, `FHEVMExecutor.sol:159-161` at 7dd58085b)
    /// sends a proof whose first byte is `0x00` to `PaddedInputter` instead of `InputVerifier`, so a
    /// proof built here must never start with it.
    function test_theFirstByteOfAnInputProofIsTheValueCountNeverZero() public {
        bytes memory one = this.encryptBatch(_uint256s(1), address(vault), alice).inputProof();
        assertEq(uint8(one[0]), 1);

        TypedValue[] memory most = new TypedValue[](254);
        for (uint8 i = 0; i < 254; i++) {
            most[i] = tvUint8(i);
        }
        bytes memory full = this.encryptBatch(most, address(vault), alice).inputProof();
        assertEq(uint8(full[0]), 254);
    }

    /// 256 values is the count whose first byte would wrap to `0x00`: it is refused, by its count. The values are
    /// `ebool`, 512 bits, so the count is what refuses them, not the 2048-bit limit.
    function test_256ValuesTheCountThatWouldWrapToZeroIsRefused() public {
        vm.expectRevert(abi.encodeWithSignature("TooManyInputs(uint256)", 256));
        this.encryptBatch(_bools(256), address(vault), alice);
    }

    /// The `bytes` form refuses 256 values too, by their count.
    function test_theBytesFormRefuses256Values() public {
        vm.expectRevert(abi.encodeWithSignature("TooManyInputs(uint256)", 256));
        this.encryptPairs(_boolPairs(256), address(vault), alice);
    }

    /// For every count an input can hold, 1 to 254, the first byte is that count, in both forms.
    function testFuzz_theFirstByteIsTheValueCountInBothForms(uint256 count) public {
        count = bound(count, 1, 254);

        bytes memory fromArray = this.encryptBatch(_bools(count), address(vault), alice).inputProof();
        assertEq(uint8(fromArray[0]), count, "array form");

        bytes memory fromBytes = this.encryptPairs(_boolPairs(count), address(vault), alice).inputProof();
        assertEq(uint8(fromBytes[0]), count, "bytes form");
    }

    /// Every single-value function produces a proof whose first byte is 1.
    function test_everySingleValueFunctionStartsItsProofWithOne() public {
        bytes memory proof;
        (, proof) = encryptBool(true, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptBool");
        (, proof) = encryptUint8(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint8");
        (, proof) = encryptUint16(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint16");
        (, proof) = encryptUint32(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint32");
        (, proof) = encryptUint64(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint64");
        (, proof) = encryptUint128(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint128");
        (, proof) = encryptUint256(1, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptUint256");
        (, proof) = encryptAddress(alice, address(vault), alice);
        assertEq(uint8(proof[0]), 1, "encryptAddress");
        assertEq(uint8(encryptValue(tvBool(true), address(vault), alice).inputProof()[0]), 1, "encryptValue");
    }

    /// Every fixed-arity form produces a proof whose first byte is its arity, 1 to 5.
    function test_everyFixedArityFormStartsItsProofWithItsArity() public {
        TypedValue memory v = tvBool(true);
        assertEq(uint8(encryptValues(v, address(vault), alice).inputProof()[0]), 1);
        assertEq(uint8(encryptValues(v, v, address(vault), alice).inputProof()[0]), 2);
        assertEq(uint8(encryptValues(v, v, v, address(vault), alice).inputProof()[0]), 3);
        assertEq(uint8(encryptValues(v, v, v, v, address(vault), alice).inputProof()[0]), 4);
        assertEq(uint8(encryptValues(v, v, v, v, v, address(vault), alice).inputProof()[0]), 5);
    }

    function _bools(uint256 count) private pure returns (TypedValue[] memory batch) {
        batch = new TypedValue[](count);
        for (uint256 i = 0; i < count; i++) {
            batch[i] = tvBool(i % 2 == 0);
        }
    }

    /// `ebool` is type id 0.
    function _boolPairs(uint256 count) private pure returns (bytes memory pairs) {
        for (uint256 i = 0; i < count; i++) {
            pairs = abi.encodePacked(pairs, abi.encode(uint8(0), uint256(i % 2)));
        }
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
