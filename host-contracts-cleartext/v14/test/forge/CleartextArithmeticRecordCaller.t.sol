// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";

import {ForgeFhevmDeploy} from "../../pkg/forge/src/ForgeFhevmDeploy.sol";
import {
    ACL_ADDRESS,
    CLEARTEXT_ARITHMETIC_ADDRESS,
    CLEARTEXT_DB_ADDRESS,
    FHEVM_EXECUTOR_ADDRESS,
    HCU_LIMIT_ADDRESS
} from "../../pkg/forge/src/ForgeFhevmDeploy.sol";
import {ICleartextDB, ICleartextFHEVMExecutor} from "../../pkg/forge/src/ForgeFhevmDeploy.sol";
import {LibHostUpgradeCode} from "../../pkg/forge/src/LibHostUpgradeCode.sol";
import {
    CLEARTEXT_ARITHMETIC_CREATION_CODE,
    FhevmAddressRole,
    FhevmHostContracts
} from "../../pkg/forge/src/_internal/LocalHostBytecode.sol";
import {IACL} from "../../pkg/forge/src/_internal/interfaces/IACL.sol";
import {FheType as ForgeFheType} from "../../pkg/forge/src/shared/LibFheType.sol";
import {CleartextArithmetic} from "../../pkg/src/cleartext/CleartextArithmetic.sol";
import {Operators} from "../../pkg/src/cleartext/shared/FhevmOperatorsEnum.sol";
import {FheType} from "../../pkg/src/cleartext/shared/LibFheType.sol";
import {ICleartextArithmetic} from "../../pkg/src/cleartext/shared/interfaces/ICleartextArithmetic.sol";

interface IUUPSProxy {
    function upgradeToAndCall(address newImplementation, bytes calldata data) external payable;
}

/**
 * Only the executor of the stack may call the ten `record*` functions: any other caller could replace the
 * cleartext of any handle. The same tests run on four stacks, one per contract at the end of this file.
 */
abstract contract RecordCallerTests is Test, ForgeFhevmDeploy {
    /// A `record*` call that writes a value between `min` and `max` under `RESULT`.
    struct RecordCall {
        string name;
        bytes data;
        uint256 min;
        uint256 max;
    }

    /// What `RESULT` holds before a refused call. No `record*` call of this file can write it.
    uint256 internal constant UNTOUCHED = type(uint256).max;

    bytes32 internal RESULT = _handle("result", FheType.Uint8);
    bytes32 internal TWENTY = _handle("twenty", FheType.Uint8);
    bytes32 internal THREE = _handle("three", FheType.Uint8);
    bytes32 internal THREE_HUNDRED = _handle("three hundred", FheType.Uint16);
    bytes32 internal TRUE = _handle("true", FheType.Bool);

    // The stack under test, set by `_installStack`.
    CleartextArithmetic internal arithmetic;
    ICleartextDB internal db;
    address internal executor;

    address internal aclOwner;
    address internal stranger = makeAddr("stranger");

    function _installStack() internal virtual;

    function setUp() public {
        deployLocalFhevm();
        aclOwner = IACL(ACL_ADDRESS).owner();
        _installStack();

        _store(TWENTY, 20);
        _store(THREE, 3);
        _store(THREE_HUNDRED, 300);
        _store(TRUE, 1);
    }

    // -----------------------------------------------------------------------
    // The executor is accepted
    // -----------------------------------------------------------------------

    function test_theExecutorRecordsWithEveryFunction() public {
        RecordCall[10] memory calls = _everyRecordCall();
        for (uint256 i = 0; i < calls.length; i++) {
            _assertExecutorRecords(calls[i]);
        }
    }

    /// The same through a real operation, which anybody may ask the executor for.
    function test_anOperationOfTheExecutorIsRecorded() public {
        vm.prank(stranger);
        bytes32 handle = ICleartextFHEVMExecutor(executor).trivialEncrypt(42, ForgeFheType.Uint8);
        assertEq(db.get(handle), 42);
    }

    // -----------------------------------------------------------------------
    // Any other caller is refused
    // -----------------------------------------------------------------------

    function test_recordCast_refusesAStranger() public {
        _assertRefused(stranger, _recordCast());
    }

    function test_recordTrivialEncrypt_refusesAStranger() public {
        _assertRefused(stranger, _recordTrivialEncrypt());
    }

    function test_recordVerifyInput_refusesAStranger() public {
        _assertRefused(stranger, _recordVerifyInput());
    }

    function test_recordRand_refusesAStranger() public {
        _assertRefused(stranger, _recordRand());
    }

    function test_recordRandBounded_refusesAStranger() public {
        _assertRefused(stranger, _recordRandBounded());
    }

    function test_recordBinaryOp_refusesAStranger() public {
        _assertRefused(stranger, _recordBinaryOp());
    }

    function test_recordMulDiv_refusesAStranger() public {
        _assertRefused(stranger, _recordMulDiv());
    }

    function test_recordUnaryOp_refusesAStranger() public {
        _assertRefused(stranger, _recordUnaryOp());
    }

    function test_recordTernaryOp_refusesAStranger() public {
        _assertRefused(stranger, _recordTernaryOp());
    }

    function test_recordNaryOp_refusesAStranger() public {
        _assertRefused(stranger, _recordNaryOp());
    }

    function test_theACLOwnerIsRefusedByEveryFunction() public {
        _assertRefusedByEveryFunction(aclOwner);
    }

    // -----------------------------------------------------------------------
    // Reading stays open
    // -----------------------------------------------------------------------

    function test_aStrangerCanRead() public {
        vm.startPrank(stranger);
        assertEq(arithmetic.plaintexts(TWENTY), 20);
        assertTrue(arithmetic.hasPlaintext(TWENTY));
        assertFalse(arithmetic.hasPlaintext(RESULT));
        vm.stopPrank();
    }

    // -----------------------------------------------------------------------
    // One valid call per function
    // -----------------------------------------------------------------------

    function _recordCast() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(ICleartextArithmetic.recordCast, (RESULT, THREE_HUNDRED, FheType.Uint8));
        return RecordCall("recordCast", data, 44, 44);
    }

    function _recordTrivialEncrypt() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(ICleartextArithmetic.recordTrivialEncrypt, (RESULT, 42, FheType.Uint8));
        return RecordCall("recordTrivialEncrypt", data, 42, 42);
    }

    function _recordVerifyInput() internal view returns (RecordCall memory) {
        bytes32 inputHandle = _handle("input", FheType.Uint8);
        // One handle, no signature, then the cleartext of the handle.
        bytes memory proof = abi.encodePacked(uint8(1), uint8(0), inputHandle, uint256(42));
        bytes memory data =
            abi.encodeCall(ICleartextArithmetic.recordVerifyInput, (RESULT, inputHandle, proof, FheType.Uint8));
        return RecordCall("recordVerifyInput", data, 42, 42);
    }

    function _recordRand() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(ICleartextArithmetic.recordRand, (RESULT, FheType.Uint8, bytes16("seed")));
        return RecordCall("recordRand", data, 0, 255);
    }

    function _recordRandBounded() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(ICleartextArithmetic.recordRandBounded, (RESULT, 16, bytes16("seed")));
        return RecordCall("recordRandBounded", data, 0, 15);
    }

    function _recordBinaryOp() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(
            ICleartextArithmetic.recordBinaryOp, (Operators.fheAdd, RESULT, TWENTY, THREE, 0x00, FheType.Uint8)
        );
        return RecordCall("recordBinaryOp", data, 23, 23);
    }

    function _recordMulDiv() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(
            ICleartextArithmetic.recordMulDiv, (RESULT, TWENTY, THREE, bytes32(uint256(4)), 0x01, FheType.Uint8)
        );
        return RecordCall("recordMulDiv", data, 15, 15);
    }

    function _recordUnaryOp() internal view returns (RecordCall memory) {
        bytes memory data =
            abi.encodeCall(ICleartextArithmetic.recordUnaryOp, (Operators.fheNeg, RESULT, TWENTY, FheType.Uint8));
        return RecordCall("recordUnaryOp", data, 236, 236);
    }

    function _recordTernaryOp() internal view returns (RecordCall memory) {
        bytes memory data = abi.encodeCall(
            ICleartextArithmetic.recordTernaryOp, (Operators.fheIfThenElse, RESULT, TRUE, TWENTY, THREE)
        );
        return RecordCall("recordTernaryOp", data, 20, 20);
    }

    function _recordNaryOp() internal view returns (RecordCall memory) {
        bytes32[] memory values = new bytes32[](2);
        values[0] = TWENTY;
        values[1] = THREE;
        bytes memory data = abi.encodeCall(
            ICleartextArithmetic.recordNaryOp, (Operators.fheSum, RESULT, bytes32(0), values, FheType.Uint8)
        );
        return RecordCall("recordNaryOp", data, 23, 23);
    }

    function _everyRecordCall() internal view returns (RecordCall[10] memory) {
        return [
            _recordCast(),
            _recordTrivialEncrypt(),
            _recordVerifyInput(),
            _recordRand(),
            _recordRandBounded(),
            _recordBinaryOp(),
            _recordMulDiv(),
            _recordUnaryOp(),
            _recordTernaryOp(),
            _recordNaryOp()
        ];
    }

    // -----------------------------------------------------------------------
    // Assertions and helpers
    // -----------------------------------------------------------------------

    function _assertExecutorRecords(RecordCall memory call_) internal {
        _store(RESULT, UNTOUCHED);

        vm.prank(executor);
        (bool success,) = address(arithmetic).call(call_.data);

        assertTrue(success, string.concat(call_.name, ": the executor must be accepted"));
        assertGe(db.get(RESULT), call_.min, string.concat(call_.name, ": value recorded for the executor"));
        assertLe(db.get(RESULT), call_.max, string.concat(call_.name, ": value recorded for the executor"));
    }

    /// The executor makes the same call first: this proves that only the caller can explain the refusal.
    function _assertRefused(address caller, RecordCall memory call_) internal {
        _assertExecutorRecords(call_);
        _store(RESULT, UNTOUCHED);

        vm.prank(caller);
        (bool success, bytes memory returned) = address(arithmetic).call(call_.data);

        assertFalse(success, string.concat(call_.name, ": the caller must be refused"));
        assertEq(
            returned,
            abi.encodeWithSignature("CleartextErrorNotExecutor(address)", caller),
            string.concat(call_.name, ": the error must name the caller")
        );
        assertEq(db.get(RESULT), UNTOUCHED, string.concat(call_.name, ": the stored value must not change"));
    }

    function _assertRefusedByEveryFunction(address caller) internal {
        RecordCall[10] memory calls = _everyRecordCall();
        for (uint256 i = 0; i < calls.length; i++) {
            _assertRefused(caller, calls[i]);
        }
    }

    /// Writes a cleartext without a `record*` call, as the one account that the database accepts.
    function _store(bytes32 handle, uint256 value) internal {
        vm.prank(address(arithmetic));
        db.set(handle, value);
    }

    /// A handle of this chain: hash, index, chain id, type, version.
    function _handle(string memory name, FheType fheType) internal view returns (bytes32) {
        bytes21 hash = bytes21(keccak256(bytes(name)));
        return bytes32(abi.encodePacked(hash, uint8(0), uint64(block.chainid), uint8(fheType), uint8(0)));
    }

    function _upgrade(address proxy, bytes memory creationCode) internal {
        address implementation;
        assembly {
            implementation := create(0, add(creationCode, 0x20), mload(creationCode))
        }
        require(implementation != address(0), "deploy failed");
        vm.prank(aclOwner);
        IUUPSProxy(proxy).upgradeToAndCall(implementation, "");
    }
}

/// A second stack, beside the local one and at other addresses, as on a fork.
abstract contract OtherStackRecordCallerTests is RecordCallerTests {
    address[10] internal otherAddresses;

    function _arithmeticContract() internal pure virtual returns (FhevmHostContracts);

    function _installStack() internal override {
        for (uint256 role = 0; role < otherAddresses.length; role++) {
            otherAddresses[role] = makeAddr(string.concat("other stack, role ", vm.toString(role)));
        }

        _installCopy(FhevmAddressRole.ACL, ACL_ADDRESS, FhevmHostContracts.CleartextForgeACL);
        _installCopy(
            FhevmAddressRole.FHEVMExecutor, FHEVM_EXECUTOR_ADDRESS, FhevmHostContracts.CleartextForgeFHEVMExecutor
        );
        _installCopy(FhevmAddressRole.HCULimit, HCU_LIMIT_ADDRESS, FhevmHostContracts.CleartextForgeHCULimit);
        _installCopy(FhevmAddressRole.CleartextDB, CLEARTEXT_DB_ADDRESS, FhevmHostContracts.CleartextDB);
        _installCopy(FhevmAddressRole.CleartextArithmetic, CLEARTEXT_ARITHMETIC_ADDRESS, _arithmeticContract());

        executor = otherAddresses[uint8(FhevmAddressRole.FHEVMExecutor)];
        db = ICleartextDB(otherAddresses[uint8(FhevmAddressRole.CleartextDB)]);
        arithmetic = CleartextArithmetic(otherAddresses[uint8(FhevmAddressRole.CleartextArithmetic)]);

        // The copied database still has the local arithmetic as its writer.
        vm.startPrank(aclOwner);
        db.removeWriter(CLEARTEXT_ARITHMETIC_ADDRESS);
        db.addWriter(address(arithmetic));
        vm.stopPrank();
    }

    function test_theExecutorOfTheLocalStackIsRefusedByEveryFunction() public {
        _assertRefusedByEveryFunction(FHEVM_EXECUTOR_ADDRESS);
    }

    /// Copies a local proxy with its storage, then gives it an implementation patched for the other stack.
    function _installCopy(FhevmAddressRole role, address localProxy, FhevmHostContracts implementation) private {
        address proxy = otherAddresses[uint8(role)];
        vm.cloneAccount(localProxy, proxy);
        _upgrade(proxy, LibHostUpgradeCode.creationCodeFor(implementation, otherAddresses));
    }
}

/// The stack that `deployLocalFhevm()` creates.
contract CleartextForgeArithmeticRecordCallerTest is RecordCallerTests {
    function _installStack() internal override {
        arithmetic = CleartextArithmetic(CLEARTEXT_ARITHMETIC_ADDRESS);
        db = ICleartextDB(CLEARTEXT_DB_ADDRESS);
        executor = FHEVM_EXECUTOR_ADDRESS;
    }
}

/// The same stack with the arithmetic made for real chains.
contract CleartextArithmeticRecordCallerTest is RecordCallerTests {
    function _installStack() internal override {
        arithmetic = CleartextArithmetic(CLEARTEXT_ARITHMETIC_ADDRESS);
        db = ICleartextDB(CLEARTEXT_DB_ADDRESS);
        executor = FHEVM_EXECUTOR_ADDRESS;
        _upgrade(address(arithmetic), CLEARTEXT_ARITHMETIC_CREATION_CODE);
    }

    /// Without this, a failed swap would test the Forge contract twice.
    function test_theArithmeticIsNotTheForgeOne() public {
        (bool success,) = address(arithmetic).call(abi.encodeWithSignature("IS_FORGE()"));
        assertFalse(success);
    }
}

contract CleartextForgeArithmeticOtherStackRecordCallerTest is OtherStackRecordCallerTests {
    function _arithmeticContract() internal pure override returns (FhevmHostContracts) {
        return FhevmHostContracts.CleartextForgeArithmetic;
    }
}

contract CleartextArithmeticOtherStackRecordCallerTest is OtherStackRecordCallerTests {
    function _arithmeticContract() internal pure override returns (FhevmHostContracts) {
        return FhevmHostContracts.CleartextArithmetic;
    }
}
