// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {LibForkWrapper} from "../../../pkg/src/_private/LibForkWrapper.sol";
import {LibHack} from "../../../pkg/src/_private/LibHack.sol";
import {HackCheckProbe, HackCheckStack, LibHackCheck} from "../../../pkg/src/_private/LibHackCheck.sol";
import {LibHostUpgradeCode} from "../../../pkg/src/_host/LibHostUpgradeCode.sol";
import {FhevmHostContracts} from "../../../pkg/src/_host/_internal/LocalHostBytecode.sol";
import {LocalHostBootstrap} from "../../../pkg/src/_host/_internal/LocalHostBootstrap.sol";

interface IKmsVerifierReads {
    function getKmsSigners() external view returns (address[] memory);
    function getCurrentKmsContextId() external view returns (uint256);
    // The name of the host function: the selector depends on it.
    // forge-lint: disable-next-line(mixed-case-function)
    function verifyDecryptionEIP712KMSSignatures(bytes32[] memory, bytes memory, bytes memory) external returns (bool);
}

interface IInputVerifierSetup {
    function eip712Domain()
        external
        view
        returns (
            bytes1,
            string memory,
            string memory,
            uint256 chainId,
            address verifyingContract,
            bytes32,
            uint256[] memory
        );
    function initializeFromEmptyProxy(address, uint64, address[] calldata, uint256) external;
}

interface IAclReads {
    function paused() external view returns (bool);
    function persistAllowed(bytes32 handle, address account) external view returns (bool);
}

interface IHcuReadings {
    function hcuOf(bytes32 handle) external view returns (uint256);
}

interface IPlaintextsRead {
    function plaintexts(bytes32 handle) external view returns (uint256);
}

interface IExecutorAdd {
    function fheAdd(bytes32 lhs, bytes32 rhs, bytes1 scalarByte) external returns (bytes32);
}

interface IHcuAllowlist {
    function setAllowlistActivated(bool activated) external;
    function isAllowlistActivated() external view returns (bool);
}

interface IOwned {
    function owner() external view returns (address);
}

/// BROKEN EXECUTOR: accepts every input, whatever its signatures (an executor that no longer asks the
/// `InputVerifier` the library swapped, and answers yes).
contract AcceptEveryInputExecutor {
    function verifyInput(bytes32 inputHandle, address, bytes calldata, uint8) external pure returns (bytes32) {
        return inputHandle;
    }
}

/// BROKEN EXECUTOR: accepts the input but answers with another handle than the one it was given.
contract AnotherHandleExecutor {
    function verifyInput(bytes32 inputHandle, address, bytes calldata, uint8) external pure returns (bytes32) {
        return bytes32(uint256(inputHandle) ^ (1 << 255));
    }
}

/// BROKEN EXECUTOR: refuses every input before any verifier sees it (a new step, such as an allowlist).
contract RefuseEveryInputExecutor {
    error CallerNotAllowlisted(address caller);

    function verifyInput(bytes32, address, bytes calldata, uint8) external view returns (bytes32) {
        revert CallerNotAllowlisted(msg.sender);
    }
}

/**
 * THE FORK-TIME SELF-CHECK, checks 1 and 2, with no false pass.
 *
 * The stack starts as a live chain looks to the library: KMS and coprocessor signers whose keys it does not hold.
 * `LibHack.useLibrarySigners` puts the library's in place; `LibHackCheck.run` must then pass. On every broken stack
 * below, the check must refuse by name, and never pass. Each broken stack is a behaviour, not a version: the
 * library can only know that a stack is in the future, not which one.
 */
abstract contract LibHackCheckCases is TestFhevm {
    function _stack() internal view virtual returns (HackCheckStack memory);
    function _protocolConfig() internal view virtual returns (address);
    function _roles() internal view virtual returns (address[10] memory);

    bytes32 internal constant INITIALIZABLE_STORAGE =
        0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    function _hack() internal {
        HackCheckStack memory s = _stack();
        LibHack.useLibrarySigners(_protocolConfig(), s.inputVerifier, _roles());
    }

    /// External so that `vm.expectRevert` has a call frame to catch.
    function runCheck(HackCheckStack memory s) external {
        LibHackCheck.run(s);
    }

    /// Check 3 alone, for the broken stacks that checks 1 and 2 would stop first.
    function runEndToEnd(HackCheckStack memory s) external {
        LibHackCheck.checkEndToEnd(s, new HackCheckProbe());
    }

    /// Checks 1 to 3 as `run` makes them, without its snapshot: what the check writes when nothing restores it.
    function runChecksKeepingTheirState(HackCheckStack memory s) external {
        HackCheckProbe probe = new HackCheckProbe();
        LibHackCheck.checkKms(s, probe);
        LibHackCheck.checkInput(s, probe);
        LibHackCheck.checkEndToEnd(s, probe);
    }

    // -- A healthy stack --------------------------------------------------------------------------------------

    function test_onTheHackedStackTheCheckPasses() public {
        _hack();
        this.runCheck(_stack());
    }

    /// The user's tests start from the chain as it was before the check: every slot that the checks write on the
    /// stack's contracts and on the probe holds its old value afterwards, the probe has no code, and the nonce of
    /// the caller is unchanged (so the user's own deployments land at the addresses they would have had).
    /// @dev The slots are found by running the checks once under `vm.record`, inside a snapshot of the test's own.
    function test_theCheckLeavesNoTrace() public {
        _hack();
        HackCheckStack memory s = _stack();
        uint64 nonce = vm.getNonce(address(this));
        address[6] memory targets = [
            s.acl, s.executor, s.inputVerifier, s.kmsVerifier, s.hcuLimit, vm.computeCreateAddress(address(this), nonce)
        ];

        uint256 snapshot = vm.snapshotState();
        vm.record();
        this.runChecksKeepingTheirState(s);
        bytes32[][6] memory written;
        uint256 count;
        for (uint256 i = 0; i < targets.length; i++) {
            (, written[i]) = vm.accesses(targets[i]);
            count += written[i].length;
        }
        vm.revertToStateAndDelete(snapshot);
        assertGt(count, 0, "the checks write nothing: the test would prove nothing");

        bytes32[][6] memory before;
        for (uint256 i = 0; i < targets.length; i++) {
            before[i] = _load(targets[i], written[i]);
        }

        this.runCheck(s);

        assertEq(vm.getNonce(address(this)), nonce, "the caller's nonce moved");
        assertEq(targets[5].code.length, 0, "the probe is still deployed");
        for (uint256 i = 0; i < targets.length; i++) {
            bytes32[] memory afterRun = _load(targets[i], written[i]);
            for (uint256 j = 0; j < afterRun.length; j++) {
                assertEq(afterRun[j], before[i][j], string.concat("slot changed on ", vm.toString(targets[i])));
            }
        }
    }

    // -- Not hacked, or half hacked -----------------------------------------------------------------------------

    /// Without the hack the library holds no key the chain checks: its own decryption path refuses to sign.
    function test_withoutTheHackTheCheckRefuses() public {
        vm.expectPartialRevert(bytes4(keccak256("UnknownKmsSigner(address)")));
        this.runCheck(_stack());
    }

    /// The KMS half alone: check 1 passes, check 2 refuses, the library's encrypt path holding no coprocessor key.
    function test_withOnlyTheKmsHalfTheCheckRefusesTheInput() public {
        LibHack.setKmsSigners(
            _protocolConfig(),
            LocalHostBootstrap.kmsSigners(),
            LocalHostBootstrap.KMS_NODE_COUNT,
            LocalHostBootstrap.KMS_NODE_COUNT
        );
        vm.expectPartialRevert(bytes4(keccak256("UnknownCoprocessorSigner(address)")));
        this.runCheck(_stack());
    }

    // -- Broken stacks: the check must refuse --------------------------------------------------------------------

    /// BROKEN: the executor calls an `InputVerifier` at another address than the one the library swapped. The
    /// library swaps and signs for its own idea of the verifier (here a decoy with the chain's domain); the
    /// executor asks the chain's, which never saw the library's signers.
    function test_brokenStack_theExecutorCallsAnotherVerifier() public {
        LibHack.setKmsSigners(
            _protocolConfig(),
            LocalHostBootstrap.kmsSigners(),
            LocalHostBootstrap.KMS_NODE_COUNT,
            LocalHostBootstrap.KMS_NODE_COUNT
        );
        address decoy = _decoyWithTheChainsDomain();
        LibHack.swapInputVerifier(
            decoy, _roles(), LocalHostBootstrap.coprocessorSigners(), LocalHostBootstrap.COPROCESSOR_THRESHOLD
        );
        HackCheckStack memory s = _stack();
        s.inputVerifier = decoy;

        vm.expectPartialRevert(LibHackCheck.CheckInputRefused.selector);
        this.runCheck(s);
    }

    /// BROKEN: the executor accepts every input (it routes elsewhere and answers yes). Caught because it also
    /// accepts the same proof for another user.
    function test_brokenStack_theExecutorAcceptsEveryInput() public {
        _hack();
        vm.etch(_stack().executor, address(new AcceptEveryInputExecutor()).code);

        vm.expectRevert(LibHackCheck.CheckInputAcceptedForAnotherUser.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: the executor adds a step that refuses the probe before any verifier sees the input.
    function test_brokenStack_theExecutorRefusesBeforeTheVerifier() public {
        _hack();
        vm.etch(_stack().executor, address(new RefuseEveryInputExecutor()).code);

        vm.expectPartialRevert(LibHackCheck.CheckInputRefused.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: `KMSVerifier`'s getters name the library's signers, but its verification reads others (another
    /// contract, another layout). A check on getters would pass; the library's proof is refused.
    function test_brokenStack_theKmsVerifierVerifiesAgainstOtherSigners() public {
        HackCheckStack memory s = _stack();
        LibHack.swapInputVerifier(
            s.inputVerifier, _roles(), LocalHostBootstrap.coprocessorSigners(), LocalHostBootstrap.COPROCESSOR_THRESHOLD
        );
        vm.mockCall(
            s.kmsVerifier,
            abi.encodeWithSelector(IKmsVerifierReads.getKmsSigners.selector),
            abi.encode(LocalHostBootstrap.kmsSigners())
        );
        assertEq(IKmsVerifierReads(s.kmsVerifier).getKmsSigners()[0], LocalHostBootstrap.kmsSigners()[0], "getter");

        vm.expectPartialRevert(LibHackCheck.CheckKmsProofRefused.selector);
        this.runCheck(s);
    }

    /// BROKEN: `KMSVerifier` accepts every proof. Caught because it also accepts the proof for another value.
    function test_brokenStack_theKmsVerifierAcceptsEveryProof() public {
        _hack();
        HackCheckStack memory s = _stack();
        vm.mockCall(
            s.kmsVerifier,
            abi.encodeWithSelector(IKmsVerifierReads.verifyDecryptionEIP712KMSSignatures.selector),
            abi.encode(true)
        );

        vm.expectRevert(LibHackCheck.CheckKmsAcceptedAnAlteredValue.selector);
        this.runCheck(s);
    }

    /// BROKEN: the context the library signs for is not the one the chain verifies (a new context rule, a new
    /// `extraData`). The library's proof is refused.
    function test_brokenStack_theLibrarySignsForAnotherContext() public {
        _hack();
        HackCheckStack memory s = _stack();
        uint256 c = IKmsVerifierReads(s.kmsVerifier).getCurrentKmsContextId();
        vm.mockCall(
            s.kmsVerifier, abi.encodeWithSelector(IKmsVerifierReads.getCurrentKmsContextId.selector), abi.encode(c + 1)
        );

        vm.expectPartialRevert(LibHackCheck.CheckKmsProofRefused.selector);
        this.runCheck(s);
    }

    /// BROKEN: the executor accepts the input but returns another handle.
    function test_brokenStack_theExecutorReturnsAnotherHandle() public {
        _hack();
        vm.etch(_stack().executor, address(new AnotherHandleExecutor()).code);

        vm.expectPartialRevert(LibHackCheck.CheckInputReturnedAnotherHandle.selector);
        this.runCheck(_stack());
    }

    // -- Broken stacks for check 3: encrypt, add, decrypt ----------------------------------------------------------

    /// BROKEN: the chain's ACL is paused at this block. No operation can run; refused by name before trying.
    function test_brokenStack_theAclIsPaused() public {
        _hack();
        vm.mockCall(_stack().acl, abi.encodeWithSelector(IAclReads.paused.selector), abi.encode(true));

        vm.expectRevert(LibHackCheck.CheckAclPaused.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: the chain refuses the probe's operation (an HCU allowlist that does not admit it, for example).
    function test_brokenStack_theChainRefusesTheOperation() public {
        _hack();
        vm.mockCallRevert(
            _stack().executor,
            abi.encodeWithSelector(IExecutorAdd.fheAdd.selector),
            abi.encodeWithSignature("CallerNotAllowlisted(address)", address(0))
        );

        vm.expectPartialRevert(LibHackCheck.CheckOperationRefused.selector);
        this.runCheck(_stack());
    }

    /// THE HCU ALLOWLIST IS ON at the fork (`HCULimit` v0.5.0: v0.14.7 and later, and main). forge-fhevm-std is a
    /// dev tool: the dev computes whatever the allowance (owner rule, 2026-12-08). The library switches the allowlist
    /// off on the fork, and the check passes. The real contract on both generations, no mock.
    function test_withTheHcuAllowlistOnTheLibrarySwitchesItOffAndTheCheckPasses() public {
        _hack();
        HackCheckStack memory s = _stack();
        vm.prank(IOwned(s.acl).owner());
        IHcuAllowlist(s.hcuLimit).setAllowlistActivated(true);

        LibForkWrapper.switchHcuAllowlistOff(s.acl, s.hcuLimit);

        assertFalse(IHcuAllowlist(s.hcuLimit).isAllowlistActivated(), "the allowlist is still on");
        this.runCheck(s);
    }

    /// BROKEN: the allowlist is on and stays on after the library's step (the setter answers but changes nothing).
    /// The check's fresh probe is refused, as every contract of the dev's tests would be: refused with the
    /// chain's own reason.
    function test_brokenStack_theHcuAllowlistStaysOn() public {
        _hack();
        HackCheckStack memory s = _stack();
        vm.prank(IOwned(s.acl).owner());
        IHcuAllowlist(s.hcuLimit).setAllowlistActivated(true);
        vm.mockCall(s.hcuLimit, abi.encodeWithSelector(IHcuAllowlist.setAllowlistActivated.selector), "");
        LibForkWrapper.switchHcuAllowlistOff(s.acl, s.hcuLimit);
        address probe = vm.computeCreateAddress(address(this), vm.getNonce(address(this)));

        vm.expectRevert(
            abi.encodeWithSelector(
                LibHackCheck.CheckOperationRefused.selector,
                abi.encodeWithSignature("CallerNotAllowlisted(address)", probe)
            )
        );
        this.runCheck(s);
    }

    /// BROKEN: the chain's `HCULimit` took no reading of the sum: the wrapper answered while the chain's executor
    /// did not run the operation.
    function test_brokenStack_theChainsExecutorDidNotRunTheOperation() public {
        _hack();
        vm.mockCall(_stack().hcuLimit, abi.encodeWithSelector(IHcuReadings.hcuOf.selector), abi.encode(uint256(0)));

        vm.expectPartialRevert(LibHackCheck.CheckNoHcuReading.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: the wrapper's record is not what the chain computed. The decryptions give another value than
    /// `a + b`, and both decryptions agree with each other, so only the comparison with `a + b` catches it.
    function test_brokenStack_theWrapperRecordsAnotherValue() public {
        _hack();
        vm.mockCall(
            _stack().executor, abi.encodeWithSelector(IPlaintextsRead.plaintexts.selector), abi.encode(uint256(7))
        );

        vm.expectPartialRevert(LibHackCheck.CheckUserDecryptGaveAnotherValue.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: the public decryption reads another value than the user decryption (the record of the sum changes
    /// between two reads). The user decryption gives `a + b`; only the comparison of the public value with
    /// `a + b` catches it.
    /// @dev Check 3 alone, with a fixed seed: `a` and `b` are the first two draws of `checkEndToEnd`, so the test
    ///      draws them first, then reseeds. If the draws ever moved, the user decryption would read another value
    ///      than `a + b` and the test would fail on another error, never pass.
    function test_brokenStack_thePublicDecryptionReadsAnotherValue() public {
        _hack();
        uint256 seed = uint256(keccak256("fhevm.hack.check.test.seed"));
        vm.setSeed(seed);
        uint256 a = vm.randomUint(1, 1 << 62);
        uint256 b = vm.randomUint(1, 1 << 62);
        if (b == a) b = a + 1;
        vm.setSeed(seed);

        bytes[] memory answers = new bytes[](2);
        answers[0] = abi.encode(a + b);
        answers[1] = abi.encode(a + b + 1);
        vm.mockCalls(_stack().executor, abi.encodeWithSelector(IPlaintextsRead.plaintexts.selector), answers);

        vm.expectRevert(
            abi.encodeWithSelector(LibHackCheck.CheckPublicDecryptGaveAnotherValue.selector, a + b, a + b + 1)
        );
        this.runEndToEnd(_stack());
    }

    /// BROKEN: the chain's ACL lets anyone decrypt. Caught because a user nobody allowed is allowed.
    function test_brokenStack_theAclLetsAnyoneDecrypt() public {
        _hack();
        vm.mockCall(_stack().acl, abi.encodeWithSelector(IAclReads.persistAllowed.selector), abi.encode(true));

        vm.expectPartialRevert(LibHackCheck.CheckAclAllowsAnUnauthorizedUser.selector);
        this.runCheck(_stack());
    }

    /// BROKEN: the chain's ACL refuses the user the probe allowed. The library's user decryption refuses by name.
    function test_brokenStack_theAclRefusesTheUser() public {
        _hack();
        vm.mockCall(_stack().acl, abi.encodeWithSelector(IAclReads.persistAllowed.selector), abi.encode(false));

        vm.expectPartialRevert(bytes4(keccak256("CleartextErrorUserNotAuthorizedForDecrypt(bytes32,address)")));
        this.runCheck(_stack());
    }

    /// BROKEN, check 3 alone: `KMSVerifier` accepts every proof. Check 1 stops it first in `run`; check 3 refuses
    /// it too, because it also accepts the proof of the sum for `a + b + 1`.
    function test_brokenStack_endToEnd_theKmsVerifierAcceptsEveryProof() public {
        _hack();
        vm.mockCall(
            _stack().kmsVerifier,
            abi.encodeWithSelector(IKmsVerifierReads.verifyDecryptionEIP712KMSSignatures.selector),
            abi.encode(true)
        );

        vm.expectRevert(LibHackCheck.CheckKmsAcceptedAnotherSum.selector);
        this.runEndToEnd(_stack());
    }

    /// BROKEN, check 3 alone: `KMSVerifier` refuses every proof, the proof of the decrypted sum included.
    function test_brokenStack_endToEnd_theKmsVerifierRefusesEveryProof() public {
        _hack();
        vm.mockCall(
            _stack().kmsVerifier,
            abi.encodeWithSelector(IKmsVerifierReads.verifyDecryptionEIP712KMSSignatures.selector),
            abi.encode(false)
        );

        vm.expectPartialRevert(LibHackCheck.CheckKmsRefusedTheSum.selector);
        this.runEndToEnd(_stack());
    }

    // -- Helpers ------------------------------------------------------------------------------------------------

    /// A second `InputVerifier` proxy with the chain's EIP-712 domain.
    function _decoyWithTheChainsDomain() internal returns (address decoy) {
        (,,, uint256 chainId, address verifyingContract,,) = IInputVerifierSetup(_stack().inputVerifier).eip712Domain();
        bytes memory code = LibHostUpgradeCode.creationCodeFor(FhevmHostContracts.InputVerifier, _roles());
        address implementation;
        assembly {
            implementation := create(0, add(code, 0x20), mload(code))
        }
        decoy = address(new ERC1967Proxy(implementation, ""));
        vm.store(decoy, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        address[] memory placeholder = new address[](1);
        placeholder[0] = makeAddr("libhack-check-decoy-signer");
        vm.prank(IOwned(_stack().acl).owner());
        // forge-lint: disable-next-line(unsafe-typecast)
        IInputVerifierSetup(decoy).initializeFromEmptyProxy(verifyingContract, uint64(chainId), placeholder, 1);
    }

    function _load(address target, bytes32[] memory slots) internal view returns (bytes32[] memory values) {
        values = new bytes32[](slots.length);
        for (uint256 i = 0; i < slots.length; i++) {
            values[i] = vm.load(target, slots[i]);
        }
    }

    /// Signers whose keys the library does not hold, as a live chain has them.
    function _foreignSigners(string memory label, uint256 count) internal returns (address[] memory out) {
        out = new address[](count);
        for (uint256 i = 0; i < count; i++) {
            out[i] = makeAddr(string.concat(label, vm.toString(i)));
        }
    }
}
