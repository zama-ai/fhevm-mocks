// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibHack} from "../../pkg/src/_private/LibHack.sol";

/// The `ProtocolConfig` reads that v14 and the next generation share, by name and signature.
interface IKmsReads {
    function getCurrentKmsContextId() external view returns (uint256);
    function getCurrentKmsContextAndEpoch() external view returns (uint256 contextId, uint256 epochId);
    function getKmsSigners() external view returns (address[] memory);
    function getKmsSignersForContext(uint256 kmsContextId) external view returns (address[] memory);
    function isKmsSigner(address signer) external view returns (bool);
    function isKmsSignerForContext(uint256 kmsContextId, address signer) external view returns (bool);
    function getPublicDecryptionThreshold() external view returns (uint256);
    function getPublicDecryptionThresholdForContext(uint256 kmsContextId) external view returns (uint256);
    function getUserDecryptionThreshold() external view returns (uint256);
    function getUserDecryptionThresholdForContext(uint256 kmsContextId) external view returns (uint256);
    function getKmsGenThreshold() external view returns (uint256);
    function getMpcThreshold() external view returns (uint256);
}

/**
 * LIBHACK WRITES THE KMS SIGNERS AND THRESHOLDS STRAIGHT INTO `ProtocolConfig` STORAGE, and the contract's
 * own getters must then read them. The same cases run on two layouts that must be the same: the vendored v14
 * `ProtocolConfig` (LibHackV14.t.sol) and a copy of the next generation's `ProtocolConfigBase`
 * (LibHackNextGen.t.sol).
 *
 * The slots below are computed here, from the ERC-7201 layout, independently of LibHack: the refusal cases
 * corrupt the chain's state through them, and the leftover case reads them raw.
 */
abstract contract LibHackCases is TestFhevm {
    /// keccak256(abi.encode(uint256(keccak256("fhevm.storage.ProtocolConfig")) - 1)) & ~bytes32(uint256(0xff))
    uint256 internal constant BASE = 0x80f3585af86806c5774303b06c1ee640aa83b6ef3e45df49bb26c8524500c200;
    uint256 internal constant F_NODES = 1;
    uint256 internal constant F_IS_SIGNER = 3;
    uint256 internal constant F_SIGNERS = 5;
    uint256 internal constant F_PUBLIC_THRESHOLD = 6;
    uint256 internal constant F_DESTROYED = 10;
    uint256 internal constant F_LATEST_ACTIVE = 11;
    uint256 internal constant F_CONTEXT_STATE = 14;

    /// The contract under test.
    function _protocolConfig() internal view virtual returns (address);

    /// External, so that `vm.expectRevert` has a call frame to catch.
    function hack(address protocolConfig, address[] memory signers, uint256 publicThreshold, uint256 userThreshold)
        external
        returns (uint256)
    {
        return LibHack.setKmsSigners(protocolConfig, signers, publicThreshold, userThreshold);
    }

    // -- What ProtocolConfig reads after the hack -------------------------------------------------------------

    /// The signers and both decryption thresholds that the getters return are the ones LibHack wrote.
    function test_protocolConfigReadsTheNewSignersAndThresholds() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        uint256 c = pc.getCurrentKmsContextId();
        address[] memory signers = _newSigners(3);

        this.hack(address(pc), signers, 2, 3);

        _assertSigners(pc.getKmsSigners(), signers);
        _assertSigners(pc.getKmsSignersForContext(c), signers);
        for (uint256 i = 0; i < signers.length; i++) {
            assertTrue(pc.isKmsSigner(signers[i]), "isKmsSigner(new)");
            assertTrue(pc.isKmsSignerForContext(c, signers[i]), "isKmsSignerForContext(new)");
        }
        assertEq(pc.getPublicDecryptionThreshold(), 2, "public threshold");
        assertEq(pc.getPublicDecryptionThresholdForContext(c), 2, "public threshold for c");
        assertEq(pc.getUserDecryptionThreshold(), 3, "user threshold");
        assertEq(pc.getUserDecryptionThresholdForContext(c), 3, "user threshold for c");
    }

    /// The context and the epoch stay the chain's: no context is created, and LibHack returns the one it wrote.
    function test_theContextAndEpochStayTheChains() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        (uint256 c, uint256 e) = pc.getCurrentKmsContextAndEpoch();

        uint256 written = this.hack(address(pc), _newSigners(2), 1, 1);

        assertEq(written, c, "returned context");
        (uint256 cAfter, uint256 eAfter) = pc.getCurrentKmsContextAndEpoch();
        assertEq(cAfter, c, "context unchanged");
        assertEq(eAfter, e, "epoch unchanged");
    }

    /// The chain's signers are no longer signers.
    function test_theOldSignersAreNoLongerSigners() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        uint256 c = pc.getCurrentKmsContextId();
        address[] memory old = pc.getKmsSigners();

        this.hack(address(pc), _newSigners(2), 1, 1);

        for (uint256 i = 0; i < old.length; i++) {
            assertFalse(pc.isKmsSigner(old[i]), "isKmsSigner(old)");
            assertFalse(pc.isKmsSignerForContext(c, old[i]), "isKmsSignerForContext(old)");
        }
    }

    /// A signer in both lists stays a signer: clearing the old flags does not undo a new one.
    function test_aSignerInBothListsStaysASigner() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        address kept = pc.getKmsSigners()[1];
        address[] memory signers = _newSigners(2);
        signers[1] = kept;

        this.hack(address(pc), signers, 2, 2);

        assertTrue(pc.isKmsSigner(kept), "kept signer");
        _assertSigners(pc.getKmsSigners(), signers);
    }

    /// A list shorter than the chain's leaves no old entry behind the new length, in raw storage.
    function test_aShorterListZeroesTheLeftoverEntries() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        uint256 c = pc.getCurrentKmsContextId();
        uint256 oldLength = pc.getKmsSigners().length;
        assertGt(oldLength, 1, "fixture: the chain has more than one signer");

        this.hack(address(pc), _newSigners(1), 1, 1);

        bytes32 lengthSlot = _signersLengthSlot(c);
        assertEq(uint256(vm.load(address(pc), lengthSlot)), 1, "length");
        for (uint256 j = 1; j < oldLength; j++) {
            assertEq(vm.load(address(pc), _signerEntrySlot(lengthSlot, j)), bytes32(0), "leftover entry");
        }
    }

    /// A list longer than the chain's is written whole.
    function test_aLongerListIsWrittenWhole() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        address[] memory signers = _newSigners(pc.getKmsSigners().length + 3);

        this.hack(address(pc), signers, 1, 1);

        _assertSigners(pc.getKmsSigners(), signers);
    }

    /// The KMS generation and MPC thresholds are not decryption thresholds, and LibHack leaves them alone.
    function test_theOtherThresholdsAreUntouched() public {
        IKmsReads pc = IKmsReads(_protocolConfig());
        uint256 kmsGen = pc.getKmsGenThreshold();
        uint256 mpc = pc.getMpcThreshold();

        this.hack(address(pc), _newSigners(2), 1, 1);

        assertEq(pc.getKmsGenThreshold(), kmsGen, "kmsGen threshold");
        assertEq(pc.getMpcThreshold(), mpc, "mpc threshold");
    }

    // -- Refused requests: nothing is written ---------------------------------------------------------------

    function test_anEmptyListIsRefused() public {
        _expectRefusedUnchanged(new address[](0), 1, 1, abi.encodeWithSelector(LibHack.HackEmptySigners.selector));
    }

    /// 255 signers is the most a decryption proof can count (one byte); 256 is refused.
    function test_moreThan255SignersAreRefused() public {
        _expectRefusedUnchanged(
            _newSigners(256), 1, 1, abi.encodeWithSelector(LibHack.HackTooManySigners.selector, uint256(256))
        );
    }

    function test_aNullSignerIsRefused() public {
        address[] memory signers = _newSigners(3);
        signers[1] = address(0);
        _expectRefusedUnchanged(signers, 1, 1, abi.encodeWithSelector(LibHack.HackNullSigner.selector, uint256(1)));
    }

    function test_aDuplicateSignerIsRefused() public {
        address[] memory signers = _newSigners(3);
        signers[2] = signers[0];
        _expectRefusedUnchanged(signers, 1, 1, abi.encodeWithSelector(LibHack.HackDuplicateSigner.selector, signers[0]));
    }

    function test_aZeroPublicThresholdIsRefused() public {
        _expectRefusedUnchanged(
            _newSigners(2),
            0,
            1,
            abi.encodeWithSelector(LibHack.HackRequestedThresholdOutOfRange.selector, "publicDecryption", 0, 2)
        );
    }

    function test_aPublicThresholdAboveTheSignerCountIsRefused() public {
        _expectRefusedUnchanged(
            _newSigners(2),
            3,
            1,
            abi.encodeWithSelector(LibHack.HackRequestedThresholdOutOfRange.selector, "publicDecryption", 3, 2)
        );
    }

    function test_aZeroUserThresholdIsRefused() public {
        _expectRefusedUnchanged(
            _newSigners(2),
            1,
            0,
            abi.encodeWithSelector(LibHack.HackRequestedThresholdOutOfRange.selector, "userDecryption", 0, 2)
        );
    }

    function test_aUserThresholdAboveTheSignerCountIsRefused() public {
        _expectRefusedUnchanged(
            _newSigners(2),
            1,
            3,
            abi.encodeWithSelector(LibHack.HackRequestedThresholdOutOfRange.selector, "userDecryption", 3, 2)
        );
    }

    // -- Refused chain state: a layout this release does not know -------------------------------------------

    function test_anAddressWithoutCodeIsRefused() public {
        address nobody = makeAddr("nobody");
        vm.expectRevert(abi.encodeWithSelector(LibHack.HackNoCode.selector, nobody));
        this.hack(nobody, _newSigners(2), 1, 1);
    }

    function test_aContextThatIsNotActiveIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        vm.store(pc, _mapSlot(c, F_CONTEXT_STATE), bytes32(uint256(2)));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsContextNotActive.selector, c, uint256(2)));
    }

    function test_aContextWithoutNodesIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        vm.store(pc, _mapSlot(c, F_NODES), bytes32(0));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsContextHasNoNodes.selector, c));
    }

    function test_aDestroyedContextIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        vm.store(pc, _mapSlot(c, F_DESTROYED), bytes32(uint256(1)));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsContextDestroyed.selector, c));
    }

    function test_anEmptyChainSignerListIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        vm.store(pc, _signersLengthSlot(c), bytes32(0));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsSignerListOutOfRange.selector, c, uint256(0)));
    }

    function test_aChainSignerListAbove255IsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        vm.store(pc, _signersLengthSlot(c), bytes32(uint256(256)));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsSignerListOutOfRange.selector, c, uint256(256)));
    }

    function test_aChainSignerWithoutItsFlagIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        address first = IKmsReads(pc).getKmsSigners()[0];
        vm.store(pc, _isSignerSlot(c, first), bytes32(0));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsSignerNotFlagged.selector, c, first));
    }

    function test_aZeroChainThresholdIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        uint256 n = IKmsReads(pc).getKmsSigners().length;
        vm.store(pc, _mapSlot(c, F_PUBLIC_THRESHOLD), bytes32(0));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsThresholdOutOfRange.selector, c, uint256(0), n));
    }

    function test_aChainThresholdAboveItsSignerCountIsRefused() public {
        address pc = _protocolConfig();
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        uint256 n = IKmsReads(pc).getKmsSigners().length;
        vm.store(pc, _mapSlot(c, F_PUBLIC_THRESHOLD), bytes32(n + 1));

        _expectChainRefused(pc, abi.encodeWithSelector(LibHack.HackKmsThresholdOutOfRange.selector, c, n + 1, n));
    }

    // -- Helpers ---------------------------------------------------------------------------------------------

    function _newSigners(uint256 count) internal returns (address[] memory signers) {
        signers = new address[](count);
        for (uint256 i = 0; i < count; i++) {
            signers[i] = makeAddr(string.concat("libhack-signer-", vm.toString(i)));
        }
    }

    /// A refused request writes nothing: the getters read the chain's signers and threshold as before.
    function _expectRefusedUnchanged(
        address[] memory signers,
        uint256 publicThreshold,
        uint256 userThreshold,
        bytes memory expectedError
    ) internal {
        IKmsReads pc = IKmsReads(_protocolConfig());
        address[] memory before = pc.getKmsSigners();
        uint256 thresholdBefore = pc.getPublicDecryptionThreshold();

        vm.expectRevert(expectedError);
        this.hack(address(pc), signers, publicThreshold, userThreshold);

        _assertSigners(pc.getKmsSigners(), before);
        assertEq(pc.getPublicDecryptionThreshold(), thresholdBefore, "threshold unchanged");
    }

    /// A refused chain state is refused before any write: no new signer gets its flag.
    function _expectChainRefused(address pc, bytes memory expectedError) internal {
        uint256 c = IKmsReads(pc).getCurrentKmsContextId();
        address[] memory signers = _newSigners(2);

        vm.expectRevert(expectedError);
        this.hack(pc, signers, 1, 1);

        for (uint256 i = 0; i < signers.length; i++) {
            assertEq(vm.load(pc, _isSignerSlot(c, signers[i])), bytes32(0), "no new flag written");
        }
    }

    function _assertSigners(address[] memory actual, address[] memory expected) internal pure {
        assertEq(actual.length, expected.length, "signer count");
        for (uint256 i = 0; i < expected.length; i++) {
            assertEq(actual[i], expected[i], "signer");
        }
    }

    /// `mapping(uint256 contextId => T)` at field `field`: entry `c`.
    function _mapSlot(uint256 c, uint256 field) internal pure returns (bytes32) {
        return keccak256(abi.encode(c, BASE + field));
    }

    /// `mapping(uint256 => mapping(address => bool)) isKmsSignerForContext`: entry `[c][signer]`.
    function _isSignerSlot(uint256 c, address signer) internal pure returns (bytes32) {
        return keccak256(abi.encode(signer, _mapSlot(c, F_IS_SIGNER)));
    }

    /// `mapping(uint256 => address[]) kmsSignerAddressesForContext`: the length slot of entry `c`.
    function _signersLengthSlot(uint256 c) internal pure returns (bytes32) {
        return _mapSlot(c, F_SIGNERS);
    }

    /// Element `j` of the dynamic array whose length is at `lengthSlot`.
    function _signerEntrySlot(bytes32 lengthSlot, uint256 j) internal pure returns (bytes32) {
        return bytes32(uint256(keccak256(abi.encode(lengthSlot))) + j);
    }
}
