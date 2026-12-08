// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint64, externalEuint8, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ApiContractBase} from "./ApiContractBase.sol";
import {ApiContractDapp} from "./contracts/ApiContractDapp.sol";

/// API contract cases ([C-11]): recorded cleartexts, handle wrappers, and the unknown-handle cheats on the
/// in-memory stack (API spec §6, §7, E4, E5). No fork.
contract ApiContractCheatsTest is ApiContractBase {
    ApiContractDapp internal dapp;

    function setUp() public override {
        super.setUp();
        dapp = _deployDapp();
    }

    // ----- external forms of internal SDK functions, for the revert assertions -----

    function extPlaintextOf(euint64 h) external returns (uint64) {
        return plaintextOf(h);
    }

    function extToEuint64(bytes32 h) external view returns (euint64) {
        return toEuint64(h);
    }

    function extToExternalEuint64(bytes32 h) external view returns (externalEuint64) {
        return toExternalEuint64(h);
    }

    function extForkUnknown(euint64 h, uint64 clear) external {
        forkUnknown(h, clear);
    }

    function extResetForkUnknown(euint64 h) external {
        resetForkUnknown(h);
    }

    function extForkUnknownDefault(uint256 kind) external {
        if (kind == 0) {
            forkUnknownDefaultEbool(true);
        } else if (kind == 1) {
            forkUnknownDefaultEuint8(1);
        } else if (kind == 2) {
            forkUnknownDefaultEuint16(1);
        } else if (kind == 3) {
            forkUnknownDefaultEuint32(1);
        } else if (kind == 4) {
            forkUnknownDefaultEuint64(1);
        } else if (kind == 5) {
            forkUnknownDefaultEuint128(1);
        } else if (kind == 6) {
            forkUnknownDefaultEuint256(1);
        } else {
            forkUnknownDefaultEaddress(address(1));
        }
    }

    function extForkUnknownRefuseType(uint256 kind) external {
        if (kind == 0) {
            forkUnknownRefuseEbool();
        } else if (kind == 1) {
            forkUnknownRefuseEuint8();
        } else if (kind == 2) {
            forkUnknownRefuseEuint16();
        } else if (kind == 3) {
            forkUnknownRefuseEuint32();
        } else if (kind == 4) {
            forkUnknownRefuseEuint64();
        } else if (kind == 5) {
            forkUnknownRefuseEuint128();
        } else if (kind == 6) {
            forkUnknownRefuseEuint256();
        } else {
            forkUnknownRefuseEaddress();
        }
    }

    function extForkUnknownRefuse() external {
        forkUnknownRefuse();
    }

    function extForkUnknownDeterministic() external {
        forkUnknownDeterministic();
    }

    // ----- §6: recorded cleartexts -----

    // M-157 — API spec: §6 `plaintextOf` (reverts when none)
    function testPlaintextOfAHandleWithNoRecordReverts() public {
        euint64 never = _neverComputed(_computeSum(dapp, 3, 4));

        _assertReverts(abi.encodeCall(this.extPlaintextOf, (never)), "plaintextOf with no record must revert");
    }

    // M-158 — API spec: E4 (`hasPlaintext` of the zero handle)
    function testHasPlaintextOfTheZeroHandleIsFalse() public {
        assertFalse(hasPlaintext(euint64.wrap(bytes32(0))), "hasPlaintext(zero handle)");
    }

    // M-159 — API spec: E4 (`hasPlaintext` of a handle the stack never computed and was never told about)
    function testHasPlaintextOfANeverComputedHandleIsFalse() public {
        euint64 never = _neverComputed(_computeSum(dapp, 3, 4));

        assertFalse(hasPlaintext(never), "hasPlaintext(never computed)");
    }

    // M-160 — API spec: E4 (`hasPlaintext` of a handle minted for another chain)
    function testHasPlaintextOfAHandleNamingAnotherChainIsFalse() public {
        euint64 elsewhere = _otherChain(_computeSum(dapp, 3, 4));

        assertFalse(hasPlaintext(elsewhere), "hasPlaintext(handle of another chain)");
    }

    // M-162 — API spec: E5, §6 `tryPlaintextOf` (miss)
    function testTryPlaintextOfOnAMissReturnsFalseAndZero() public {
        euint64 never = _neverComputed(_computeSum(dapp, 3, 4));

        (bool exists, uint64 clear) = tryPlaintextOf(never);

        assertFalse(exists, "exists on a miss");
        assertEq(uint256(clear), 0, "placeholder on a miss");
    }

    // M-162 — API spec: §6 `tryPlaintextOf` (hit, non-zero value)
    function testTryPlaintextOfOnAHitReturnsTrueAndTheValue() public {
        euint64 h = _storeX(dapp, 7);

        (bool exists, uint64 clear) = tryPlaintextOf(h);

        assertTrue(exists, "exists on a hit");
        assertEq(uint256(clear), 7, "value on a hit");
    }

    // M-162 — API spec: §6 `tryPlaintextOf` (hit, value 0: `exists` tells it from a miss)
    function testTryPlaintextOfOnAHitOfZeroReturnsTrueAndZero() public {
        euint64 h = _storeX(dapp, 0);

        (bool exists, uint64 clear) = tryPlaintextOf(h);

        assertTrue(exists, "exists on a hit of 0");
        assertEq(uint256(clear), 0, "value on a hit of 0");
    }

    // ----- §6: `to*` and `toExternal*` -----

    // M-163 — API spec: §6 `toEuint64` (zero word)
    function testToEuint64OfTheZeroWordReverts() public {
        _assertReverts(abi.encodeCall(this.extToEuint64, (bytes32(0))), "toEuint64(zero word) must revert");
    }

    // M-163 — API spec: §6 `toEuint64` (type byte other than the one asked)
    function testToEuint64OfAComputedHandleOfAnotherTypeReverts() public {
        dapp.computeSmall();
        bytes32 raw = euint8.unwrap(dapp.small());

        _assertReverts(abi.encodeCall(this.extToEuint64, (raw)), "toEuint64(euint8 handle) must revert");
    }

    // M-163 — API spec: §6 `toEuint64` (wrong kind: an input handle)
    function testToEuint64OfAnInputHandleReverts() public {
        (externalEuint64 enc,) = encryptUint64(5, address(dapp), user);
        bytes32 raw = externalEuint64.unwrap(enc);

        _assertReverts(abi.encodeCall(this.extToEuint64, (raw)), "toEuint64(input handle) must revert");
    }

    // M-163 — API spec: §6 `toEuint64` (a valid computed handle)
    function testToEuint64OfAComputedEuint64HandleReturns() public {
        bytes32 raw = euint64.unwrap(_computeSum(dapp, 3, 4));

        toEuint64(raw);
    }

    // M-164 — API spec: §6 `toExternalEuint64` (zero word)
    function testToExternalEuint64OfTheZeroWordReverts() public {
        _assertReverts(
            abi.encodeCall(this.extToExternalEuint64, (bytes32(0))), "toExternalEuint64(zero word) must revert"
        );
    }

    // M-164 — API spec: §6 `toExternalEuint64` (wrong kind: a computed handle)
    function testToExternalEuint64OfAComputedHandleReverts() public {
        bytes32 raw = euint64.unwrap(_computeSum(dapp, 3, 4));

        _assertReverts(
            abi.encodeCall(this.extToExternalEuint64, (raw)), "toExternalEuint64(computed handle) must revert"
        );
    }

    // M-164 — API spec: §6 `toExternalEuint64` (type byte other than the one asked)
    function testToExternalEuint64OfAnInputHandleOfAnotherTypeReverts() public {
        (externalEuint8 enc,) = encryptUint8(5, address(dapp), user);
        bytes32 raw = externalEuint8.unwrap(enc);

        _assertReverts(
            abi.encodeCall(this.extToExternalEuint64, (raw)), "toExternalEuint64(euint8 input handle) must revert"
        );
    }

    // M-164 — API spec: §6 `toExternalEuint64` (a valid input handle)
    function testToExternalEuint64OfAnEuint64InputHandleReturns() public {
        (externalEuint64 enc,) = encryptUint64(5, address(dapp), user);

        toExternalEuint64(externalEuint64.unwrap(enc));
    }

    // ----- §7: unknown-handle cheats are fork only -----

    // M-167 — API spec: §7 `forkUnknown` (in memory: refused by name)
    function testForkUnknownInMemoryIsRefused() public {
        euint64 h = _computeSum(dapp, 3, 4);

        _assertRefused(abi.encodeCall(this.extForkUnknown, (h, 9)), "forkUnknown in memory");
    }

    // M-167 — API spec: §7 `resetForkUnknown` (in memory: refused by name)
    function testResetForkUnknownInMemoryIsRefused() public {
        euint64 h = _computeSum(dapp, 3, 4);

        _assertRefused(abi.encodeCall(this.extResetForkUnknown, (h)), "resetForkUnknown in memory");
    }

    // M-167 — API spec: §7 `forkUnknownDefaultE*`, every type (in memory: refused by name)
    function testForkUnknownDefaultOfEveryTypeInMemoryIsRefused() public {
        for (uint256 kind = 0; kind < 8; kind++) {
            _assertRefused(
                abi.encodeCall(this.extForkUnknownDefault, (kind)),
                string.concat("forkUnknownDefaultE* in memory, type index ", vm.toString(kind))
            );
        }
    }

    // M-167 — API spec: §7 `forkUnknownRefuseE*`, every type (in memory: refused by name)
    function testForkUnknownRefuseOfEveryTypeInMemoryIsRefused() public {
        for (uint256 kind = 0; kind < 8; kind++) {
            _assertRefused(
                abi.encodeCall(this.extForkUnknownRefuseType, (kind)),
                string.concat("forkUnknownRefuseE* in memory, type index ", vm.toString(kind))
            );
        }
    }

    // M-167 — API spec: §7 `forkUnknownRefuse` (in memory: refused by name)
    function testForkUnknownRefuseInMemoryIsRefused() public {
        _assertRefused(abi.encodeCall(this.extForkUnknownRefuse, ()), "forkUnknownRefuse in memory");
    }

    // M-167 — API spec: §7 `forkUnknownDeterministic` (in memory: refused by name)
    function testForkUnknownDeterministicInMemoryIsRefused() public {
        _assertRefused(abi.encodeCall(this.extForkUnknownDeterministic, ()), "forkUnknownDeterministic in memory");
    }
}
