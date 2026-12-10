// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint256} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput} from "../../../pkg/src/TestFhevm.sol";
import {ICleartextErrors} from "../../../pkg/src/ICleartextErrors.sol";
import {UserVault} from "../../decryptUser/UserVault.sol";

/// @notice Every error that `decryptPublic` reaches, on the in-memory stack, each expected with its arguments. The
///         handles are checked first, then the ACL. The example of the reference calls only the public API, `vault`
///         and `decryptPublicExternally`, which the cleartext page describes once.
contract PublicDecryptionErrorsExample is TestFhevm {
    uint256 internal constant MAX_REQUEST_BITS = 2048;

    UserVault internal vault;
    address internal alice;

    function setUp() public override {
        super.setUp();
        vault = new UserVault();
        alice = makeAddr("alice");
        EncryptedInput memory e = encryptValues(tvUint8(42), address(vault), alice);
        vm.prank(alice);
        vault.setEUint8(e.externalEuint8At(0), e.inputProof(), alice);
        EncryptedInput memory f = encryptValues(tvUint256(7), address(vault), alice);
        vm.prank(alice);
        vault.setEUint256(f.externalEuint256At(0), f.inputProof(), alice);
    }

    // ----- External wrappers: `decryptPublic` reverts inside the test, and `vm.expectRevert` catches an external call

    // [!region decryptPublicExternally]
    function decryptPublicExternally(euint8 value) external returns (uint8) {
        return decryptPublic(value);
    }

    // [!endregion decryptPublicExternally]

    function decryptPublicExternally(bytes32[] memory handles) external {
        decryptPublic(handles);
    }

    function test_aRequestWithNoHandleIsRefused() public {
        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorEmptyCtHandles.selector));
        this.decryptPublicExternally(new bytes32[](0));
    }

    function test_theZeroHandleIsRefused() public {
        bytes32[] memory handles = new bytes32[](1);

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorHandleUninitialized.selector, bytes32(0)));
        this.decryptPublicExternally(handles);
    }

    function test_aHandleOfAnotherChainIsRefused() public {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint8.unwrap(vault.eUint8()) ^ bytes32(uint256(1) << 16);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorHandleChainIdMismatch.selector,
                handles[0],
                uint64(block.chainid) ^ 1,
                uint64(block.chainid)
            )
        );
        this.decryptPublicExternally(handles);
    }

    function test_aHandleOfATypeThatDoesNotDecryptIsRefused() public {
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = euint8.unwrap(vault.eUint8()) | bytes32(uint256(0xff) << 8);

        vm.expectRevert(
            abi.encodeWithSelector(ICleartextErrors.CleartextErrorUnsupportedFheType.selector, handles[0], uint8(0xff))
        );
        this.decryptPublicExternally(handles);
    }

    function test_aRequestAboveTheMaximumBitSizeIsRefused() public {
        bytes32[] memory handles = new bytes32[](9);
        for (uint256 i = 0; i < handles.length; i++) {
            handles[i] = euint256.unwrap(vault.eUint256());
        }

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorMaxDecryptionRequestBitSizeExceeded.selector, MAX_REQUEST_BITS, 9 * 256
            )
        );
        this.decryptPublicExternally(handles);
    }

    // [!region handleNotAllowedForPublicDecryption]
    function test_aValueThatIsNotPubliclyDecryptableIsRefused() public {
        // The vault never called `FHE.makePubliclyDecryptable` on the value.
        euint8 value = vault.eUint8();

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorHandleNotAllowedForPublicDecryption.selector, euint8.unwrap(value)
            )
        );
        this.decryptPublicExternally(value);
    }

    // [!endregion handleNotAllowedForPublicDecryption]
}
