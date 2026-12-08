// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";

import {FORGE_VM_ADDRESS} from "../_host/IForgeVm.sol";
import {FheType} from "../_host/shared/FheType.sol";
import {Operators} from "../_host/shared/FhevmOperatorsEnum.sol";
import {ICleartextArithmetic} from "../_host/shared/interfaces/ICleartextArithmetic.sol";

/**
 * @title ForkExecutorWrapper
 * @notice The FHEVMExecutor of a forked chain, run as the chain deployed it, with every result's
 *         cleartext recorded on the side.
 *
 * @dev WHERE IT SITS. Behind the chain's own FHEVMExecutor proxy: the proxy's ERC-1967 slot names this
 *      contract, and this contract names the implementation the chain deployed (`IMPLEMENTATION`). Each
 *      call is DELEGATECALLed to that implementation with its calldata untouched, so the production code
 *      runs on the production storage, in the proxy's context: `address(this)` is the proxy through both
 *      hops, which is what lets the executor's own calls to the ACL and to HCULimit pass their caller
 *      checks.
 *
 * @dev WHAT IT ADDS. For each operation it knows, once the deployed code has returned the result handle,
 *      it asks the `CleartextArithmetic` this package deploys on the fork to record the result's
 *      cleartext. That arithmetic and its `CleartextDB` are the same pair today's swap uses
 *      (`LibForgeFhevmUpgrade.upgradeToCleartext`); only the way the executor reaches them changes.
 *
 * @dev WHAT IT DOES NOT KNOW goes through `fallback()` untouched: the getters, the upgrade functions, and
 *      any operation a newer executor added. A handle minted by such an operation has no cleartext; the
 *      HCULimit wrapper still sees it metered, so reading it later fails by name
 *      (`CleartextErrorUnrecordedResult`) instead of reading an unknown-handle policy value.
 *
 * @dev WHAT IT DEPENDS ON: the executor's operation ABI (selector, arguments, one `bytes32` returned) and
 *      the handle format (type byte at index 30). Not on the executor's storage, nor on its internal hooks,
 *      nor on the order of upstream's `Operators` enum beyond the one this package vendors.
 *
 * @dev FORGE ONLY. It calls cheatcodes (gas metering paused around the bookkeeping, so a test measures the
 *      production cost) and must never ship to a chain. The proxy it sits behind is granted cheatcodes by
 *      `LibForkWrapper.wrapWithCleartext`.
 *
 * @dev FORGE-FHEVM-STD ONLY, in `_private/`: nothing in host-contracts-cleartext, the code real deployments and
 *      upgrades come from, knows this contract.
 *
 * @dev PROPOSAL. Written to read the wrapper
 *      design as code.
 */
contract ForkExecutorWrapper {
    Vm private constant VM = Vm(FORGE_VM_ADDRESS);

    /// @dev The ERC-1967 implementation slot, which `upgradeToAndCall` checks a new implementation answers.
    bytes32 private constant ERC1967_IMPLEMENTATION_SLOT =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @notice The implementation the chain deployed, which every call is delegated to.
    address public immutable IMPLEMENTATION;

    /// @notice The `CleartextArithmetic` proxy that records the cleartexts, deployed on the fork.
    ICleartextArithmetic private immutable ARITHMETIC;

    /// @notice The markers today's cleartext contracts carry, so the SDK's probes find a cleartext executor.
    bool public constant IS_CLEARTEXT = true;
    bool public constant IS_FORGE = true;

    /// @notice Marks the wrapper, as opposed to a swapped cleartext implementation.
    bool public constant IS_WRAPPER = true;

    constructor(address implementation, address arithmetic) {
        IMPLEMENTATION = implementation;
        ARITHMETIC = ICleartextArithmetic(arithmetic);
    }

    // -- The cleartext face: what the SDK reads ------------------------------------------------------

    function plaintexts(bytes32 handle) external view returns (uint256) {
        return ARITHMETIC.plaintexts(handle);
    }

    function hasPlaintext(bytes32 handle) external view returns (bool) {
        return ARITHMETIC.hasPlaintext(handle);
    }

    function getCleartextArithmeticAddress() external view returns (address) {
        return address(ARITHMETIC);
    }

    /// @notice Lets `upgradeToAndCall(wrapper, "")` of the deployed code accept this contract. The deployed
    ///         code's own `upgradeToAndCall` is refused through the wrapper: its `onlyProxy` check compares
    ///         the ERC-1967 slot with its own address, and the slot names this wrapper.
    // forge-lint: disable-next-line(mixed-case-function)
    function proxiableUUID() external pure returns (bytes32) {
        return ERC1967_IMPLEMENTATION_SLOT;
    }

    // -- The second hop --------------------------------------------------------------------------------

    /// @dev Delegates the whole calldata to the deployed implementation, bubbles a revert verbatim, and
    ///      returns the first word of the answer: every operation returns one `bytes32` handle.
    function _delegate() private returns (bytes32 result) {
        address implementation = IMPLEMENTATION;
        assembly {
            let p := mload(0x40)
            calldatacopy(p, 0, calldatasize())
            let ok := delegatecall(gas(), implementation, p, calldatasize(), 0, 0)
            if iszero(ok) {
                returndatacopy(p, 0, returndatasize())
                revert(p, returndatasize())
            }
            returndatacopy(0, 0, 0x20)
            result := mload(0)
        }
    }

    function _typeOf(bytes32 handle) private pure returns (FheType) {
        return FheType(uint8(handle[30]));
    }

    /// @dev Bookkeeping a test did not ask for must not land on the gas it measures.
    modifier unmetered() {
        _pauseGasMetering();
        _;
        _resumeGasMetering();
    }

    function _pauseGasMetering() private {
        VM.pauseGasMetering();
    }

    function _resumeGasMetering() private {
        VM.resumeGasMetering();
    }

    function _binary(Operators op, bytes32 result, bytes32 lhs, bytes32 rhs, bytes1 scalarByte) private unmetered {
        ARITHMETIC.recordBinaryOp(op, result, lhs, rhs, scalarByte, _typeOf(lhs));
    }

    function _unary(Operators op, bytes32 result, bytes32 ct) private unmetered {
        ARITHMETIC.recordUnaryOp(op, result, ct, _typeOf(ct));
    }

    // -- Binary operations -----------------------------------------------------------------------------

    function fheAdd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheAdd, result, lhs, rhs, scalarByte);
    }

    function fheSub(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheSub, result, lhs, rhs, scalarByte);
    }

    function fheMul(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheMul, result, lhs, rhs, scalarByte);
    }

    function fheDiv(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheDiv, result, lhs, rhs, scalarByte);
    }

    function fheRem(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheRem, result, lhs, rhs, scalarByte);
    }

    function fheBitAnd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheBitAnd, result, lhs, rhs, scalarByte);
    }

    function fheBitOr(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheBitOr, result, lhs, rhs, scalarByte);
    }

    function fheBitXor(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheBitXor, result, lhs, rhs, scalarByte);
    }

    function fheShl(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheShl, result, lhs, rhs, scalarByte);
    }

    function fheShr(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheShr, result, lhs, rhs, scalarByte);
    }

    function fheRotl(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheRotl, result, lhs, rhs, scalarByte);
    }

    function fheRotr(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheRotr, result, lhs, rhs, scalarByte);
    }

    function fheEq(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheEq, result, lhs, rhs, scalarByte);
    }

    function fheNe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheNe, result, lhs, rhs, scalarByte);
    }

    function fheGe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheGe, result, lhs, rhs, scalarByte);
    }

    function fheGt(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheGt, result, lhs, rhs, scalarByte);
    }

    function fheLe(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheLe, result, lhs, rhs, scalarByte);
    }

    function fheLt(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheLt, result, lhs, rhs, scalarByte);
    }

    function fheMin(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheMin, result, lhs, rhs, scalarByte);
    }

    function fheMax(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32 result) {
        result = _delegate();
        _binary(Operators.fheMax, result, lhs, rhs, scalarByte);
    }

    // -- Unary and ternary operations ------------------------------------------------------------------

    function fheNeg(bytes32 ct) external returns (bytes32 result) {
        result = _delegate();
        _unary(Operators.fheNeg, result, ct);
    }

    function fheNot(bytes32 ct) external returns (bytes32 result) {
        result = _delegate();
        _unary(Operators.fheNot, result, ct);
    }

    function fheIfThenElse(bytes32 control, bytes32 ifTrue, bytes32 ifFalse) external returns (bytes32 result) {
        result = _delegate();
        _recordTernary(result, control, ifTrue, ifFalse);
    }

    function _recordTernary(bytes32 result, bytes32 control, bytes32 ifTrue, bytes32 ifFalse) private unmetered {
        ARITHMETIC.recordTernaryOp(Operators.fheIfThenElse, result, control, ifTrue, ifFalse);
    }

    // -- Random values ---------------------------------------------------------------------------------

    /// @dev The forge arithmetic draws from forge's randomness and ignores the seed, which the deployed
    ///      executor does not return: zero is passed.
    function fheRand(FheType randType) external returns (bytes32 result) {
        result = _delegate();
        _recordRand(result, randType);
    }

    function _recordRand(bytes32 result, FheType randType) private unmetered {
        ARITHMETIC.recordRand(result, randType, bytes16(0));
    }

    function fheRandBounded(uint256 upperBound, FheType) external returns (bytes32 result) {
        result = _delegate();
        _recordRandBounded(result, upperBound);
    }

    function _recordRandBounded(bytes32 result, uint256 upperBound) private unmetered {
        ARITHMETIC.recordRandBounded(result, upperBound, bytes16(0));
    }

    // -- N-ary operations and mulDiv -------------------------------------------------------------------

    function fheSum(bytes32[] calldata values, FheType resultType) external returns (bytes32 result) {
        result = _delegate();
        _recordNary(Operators.fheSum, result, bytes32(0), values, resultType);
    }

    function fheIsIn(bytes32 value, bytes32[] calldata values, FheType) external returns (bytes32 result) {
        result = _delegate();
        _recordNary(Operators.fheIsIn, result, value, values, _typeOf(value));
    }

    function _recordNary(Operators op, bytes32 result, bytes32 value, bytes32[] calldata values, FheType fheType)
        private
        unmetered
    {
        ARITHMETIC.recordNaryOp(op, result, value, values, fheType);
    }

    function fheMulDiv(bytes32 factor1, bytes32 factor2, bytes32 divisor, bytes1 scalarByte)
        external
        returns (bytes32 result)
    {
        result = _delegate();
        _recordMulDiv(result, factor1, factor2, divisor, scalarByte);
    }

    function _recordMulDiv(bytes32 result, bytes32 factor1, bytes32 factor2, bytes32 divisor, bytes1 scalarByte)
        private
        unmetered
    {
        ARITHMETIC.recordMulDiv(result, factor1, factor2, divisor, scalarByte, _typeOf(factor1));
    }

    // -- Cast, trivial encryption, input verification --------------------------------------------------

    function cast(bytes32 ct, FheType toType) external returns (bytes32 result) {
        result = _delegate();
        _recordCast(result, ct, toType);
    }

    function _recordCast(bytes32 result, bytes32 ct, FheType toType) private unmetered {
        ARITHMETIC.recordCast(result, ct, toType);
    }

    function trivialEncrypt(uint256 plaintext, FheType toType) external returns (bytes32 result) {
        result = _delegate();
        _recordTrivialEncrypt(result, plaintext, toType);
    }

    function _recordTrivialEncrypt(bytes32 result, uint256 plaintext, FheType toType) private unmetered {
        ARITHMETIC.recordTrivialEncrypt(result, plaintext, toType);
    }

    /// @dev The cleartext of an input travels in the proof the SDK builds; the arithmetic reads it there.
    function verifyInput(bytes32 inputHandle, address, bytes calldata inputProof, FheType inputType)
        external
        returns (bytes32 result)
    {
        result = _delegate();
        _recordVerifyInput(result, inputHandle, inputProof, inputType);
    }

    function _recordVerifyInput(bytes32 result, bytes32 inputHandle, bytes calldata inputProof, FheType inputType)
        private
        unmetered
    {
        ARITHMETIC.recordVerifyInput(result, inputHandle, inputProof, inputType);
    }

    // -- Everything else -------------------------------------------------------------------------------

    /// @notice Any selector not listed above runs the deployed code untouched: getters, upgrade functions,
    ///         and operations this wrapper does not know.
    fallback() external {
        address implementation = IMPLEMENTATION;
        assembly {
            calldatacopy(0, 0, calldatasize())
            let ok := delegatecall(gas(), implementation, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            if iszero(ok) { revert(0, returndatasize()) }
            return(0, returndatasize())
        }
    }
}
