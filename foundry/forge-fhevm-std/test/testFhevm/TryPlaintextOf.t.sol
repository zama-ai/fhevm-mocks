// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, eaddress, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {Vault} from "../encrypt/Vault.sol";

/// `tryPlaintextOf` is `hasPlaintext` and `plaintextOf` in one call: `(exists, clear)`. It never reverts
/// for a value the stack does not hold, and it keeps "the value is 0" apart from "there is no value".
contract TryPlaintextOfTest is TestFhevm {
    Vault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new Vault();
        alice = makeAddr("alice");
    }

    /// The zero word: no value, placeholder zero, no revert.
    function test_theZeroWordDoesNotExistAndReadsAsAPlaceholderZero() public {
        (bool exists, uint64 clear) = tryPlaintextOf(euint64.wrap(bytes32(0)));
        assertFalse(exists);
        assertEq(clear, 0);
    }

    /// A stored value exists and reads back — the same answer `plaintextOf` gives.
    function test_aStoredValueExistsAndReadsBack() public {
        _store(7);
        (bool exists, uint64 clear) = tryPlaintextOf(vault.eUint64());
        assertTrue(exists);
        assertEq(clear, 7);
        assertEq(clear, plaintextOf(vault.eUint64()));
    }

    /// The case `tryPlaintextOf` exists for: a stored 0 and no value both read as 0; only `exists` tells them apart.
    // [!region storedZeroVsNoValue]
    function test_tryPlaintextOfTellsAStoredZeroFromNoValue() public {
        // Alice stores an encrypted 0 in `vault`.
        (externalEuint64 zero, bytes memory proof) = encryptUint64(0, address(vault), alice);
        vm.prank(alice);
        vault.setEUint64(zero, proof);

        // A stored 0: the value exists, and the value is 0.
        (bool exists, uint64 clear) = tryPlaintextOf(vault.eUint64());
        assertTrue(exists);
        assertEq(clear, 0);

        // No value: the zero handle. `clear` is 0 too, but `exists` is false.
        (exists, clear) = tryPlaintextOf(euint64.wrap(bytes32(0)));
        assertFalse(exists);
        assertEq(clear, 0);
    }

    // [!endregion storedZeroVsNoValue]

    /// A well-formed handle this stack never computed: initialized for the dApp, absent here.
    function test_anUnknownButWellFormedHandleDoesNotExist() public {
        _store(7);
        bytes32 unknown = euint64.unwrap(vault.eUint64()) ^ bytes32(uint256(1) << 200);
        assertTrue(FHE.isInitialized(euint64.wrap(unknown)));
        (bool exists, uint64 clear) = tryPlaintextOf(euint64.wrap(unknown));
        assertFalse(exists);
        assertEq(clear, 0);
    }

    /// Every typed overload agrees with `hasPlaintext` on the zero word, whatever the type's zero is.
    function test_everyTypeAgreesWithHasPlaintextOnTheZeroWord() public {
        (bool eb, bool b) = tryPlaintextOf(ebool.wrap(bytes32(0)));
        assertFalse(eb);
        assertFalse(b);
        (bool ea, address a) = tryPlaintextOf(eaddress.wrap(bytes32(0)));
        assertFalse(ea);
        assertEq(a, address(0));
        assertFalse(hasPlaintext(ebool.wrap(bytes32(0))));
        assertFalse(hasPlaintext(eaddress.wrap(bytes32(0))));
    }

    function _store(uint64 value) internal {
        (externalEuint64 input, bytes memory proof) = encryptUint64(value, address(vault), alice);
        vm.prank(alice);
        vault.setEUint64(input, proof);
    }
}
