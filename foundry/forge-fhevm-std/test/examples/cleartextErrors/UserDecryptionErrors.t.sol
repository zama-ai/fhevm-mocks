// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint256} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm, EncryptedInput, SignedDecryptionPermit, TransportKeypair} from "../../../pkg/src/TestFhevm.sol";
import {ICleartextErrors} from "../../../pkg/src/ICleartextErrors.sol";
import {UserVault} from "../../decryptUser/UserVault.sol";

/// @notice Every error that `decrypt` and the permits of `signLegacyDecryptionPermit` reach, on the in-memory stack,
///         each expected with its arguments. One test per error, in the order the checks run: the contract list,
///         the request window, the handles, the signature, the contracts of the handles, the ACL.
///
///         The examples of the reference quote the tests between region markers: each one calls only the public API,
///         `vault`, the keys of `makeAddrAndKey`, and `decryptExternally`, which the cleartext page describes once.
contract UserDecryptionErrorsExample is TestFhevm {
    uint256 internal constant MAX_CONTRACT_ADDRESSES = 10;
    uint256 internal constant MAX_DURATION_DAYS = 365;
    uint256 internal constant MAX_REQUEST_BITS = 2048;

    // Not in ICleartextErrors: their names do not start with `CleartextError`. A test meets them only with bytes
    // broken on purpose, so their selectors are computed here.
    bytes4 internal constant MALFORMED_SIGNATURE = bytes4(keccak256("MalformedSignature()"));
    bytes4 internal constant PUBLIC_KEY_TOO_SHORT = bytes4(keccak256("PublicKeyTooShort(uint256)"));

    UserVault internal vault;
    UserVault internal otherVault;
    address internal alice;
    uint256 internal aliceKey;
    address internal bob;
    uint256 internal bobKey;

    function setUp() public override {
        super.setUp();
        vault = new UserVault();
        otherVault = new UserVault();
        (alice, aliceKey) = makeAddrAndKey("alice");
        (bob, bobKey) = makeAddrAndKey("bob");
        EncryptedInput memory e = encryptValues(tvUint8(42), address(vault), alice);
        vm.prank(alice);
        vault.setEUint8(e.externalEuint8At(0), e.inputProof(), alice);
        EncryptedInput memory f = encryptValues(tvUint256(7), address(vault), alice);
        vm.prank(alice);
        vault.setEUint256(f.externalEuint256At(0), f.inputProof(), alice);
    }

    // ----- External wrappers: `decrypt` reverts inside the test, and `vm.expectRevert` catches an external call -----

    // [!region decryptExternally]
    function decryptExternally(
        euint8 value,
        address contractAddress,
        TransportKeypair memory keypair,
        SignedDecryptionPermit memory permit
    ) external returns (uint8) {
        return decrypt(value, contractAddress, keypair, permit);
    }

    // [!endregion decryptExternally]

    function decryptExternally(
        bytes32[] memory handles,
        address contractAddress,
        TransportKeypair memory keypair,
        SignedDecryptionPermit memory permit
    ) external {
        decrypt(handles, contractAddress, keypair, permit);
    }

    // ----- The contract list of the permit -----

    // [!region emptyContractAddresses]
    function test_aPermitWithNoContractIsRefused() public {
        euint8 value = vault.eUint8();
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, new address[](0), block.timestamp, 1 days);

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorEmptyContractAddresses.selector));
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion emptyContractAddresses]

    // [!region contractAddressesMaxLengthExceeded]
    function test_aPermitWithTooManyContractsIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](MAX_CONTRACT_ADDRESSES + 1);
        contracts[0] = address(vault);
        for (uint256 i = 1; i < contracts.length; i++) {
            contracts[i] = address(uint160(0x1000 + i));
        }
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorContractAddressesMaxLengthExceeded.selector,
                MAX_CONTRACT_ADDRESSES,
                MAX_CONTRACT_ADDRESSES + 1
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion contractAddressesMaxLengthExceeded]

    // [!region accountInContractAddresses]
    function test_aPermitThatListsTheUserAmongItsContractsIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](2);
        contracts[0] = address(vault);
        contracts[1] = alice;
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(ICleartextErrors.CleartextErrorAccountInContractAddresses.selector, alice)
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion accountInContractAddresses]

    /// `CleartextErrorUserAddressEqualsContractAddress` cannot be reached: to decrypt through her own address, the
    /// user must list it in her permit, and the contract list refuses it first.
    function test_decryptingThroughTheUserAddressIsRefusedByTheContractListFirst() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = alice;
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(ICleartextErrors.CleartextErrorAccountInContractAddresses.selector, alice)
        );
        this.decryptExternally(value, alice, keypair, permit);
    }

    // ----- The request window -----

    // [!region invalidNullDurationDays]
    function test_aPermitShorterThanADayIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);
        // `signLegacyDecryptionPermit` refuses it; a permit built or changed by hand reaches the verifier.
        permit.durationSeconds = 1 hours;

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorInvalidNullDurationDays.selector));
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion invalidNullDurationDays]

    // [!region maxDurationDaysExceeded]
    function test_aPermitLongerThanTheMaximumIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);
        permit.durationSeconds = (MAX_DURATION_DAYS + 1) * 1 days;

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorMaxDurationDaysExceeded.selector,
                MAX_DURATION_DAYS,
                MAX_DURATION_DAYS + 1
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion maxDurationDaysExceeded]

    // [!region startTimestampInFuture]
    function test_aPermitThatStartsInTheFutureIsRefused() public {
        euint8 value = vault.eUint8();
        uint256 start = block.timestamp + 1;
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit = signLegacyDecryptionPermit(aliceKey, keypair, contracts, start, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorStartTimestampInFuture.selector, block.timestamp, start
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion startTimestampInFuture]

    // [!region userDecryptionRequestExpired]
    function test_anExpiredPermitIsRefused() public {
        euint8 value = vault.eUint8();
        uint256 start = block.timestamp;
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit = signLegacyDecryptionPermit(aliceKey, keypair, contracts, start, 1 days);
        vm.warp(start + 1 days + 1);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorUserDecryptionRequestExpired.selector, start + 1 days + 1, start, 1
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion userDecryptionRequestExpired]

    // ----- The handles of the request -----

    // [!region emptyCtHandles]
    function test_aRequestWithNoHandleIsRefused() public {
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorEmptyCtHandles.selector));
        this.decryptExternally(new bytes32[](0), address(vault), keypair, permit);
    }

    // [!endregion emptyCtHandles]

    // [!region handleUninitialized]
    function test_theZeroHandleIsRefused() public {
        // An encrypted variable that the contract never wrote holds the zero handle.
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = bytes32(0);
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorHandleUninitialized.selector, bytes32(0)));
        this.decryptExternally(handles, address(vault), keypair, permit);
    }

    // [!endregion handleUninitialized]

    // [!region handleChainIdMismatch]
    function test_aHandleOfAnotherChainIsRefused() public {
        // The chain id of a handle is its bits 16 to 79: flip the lowest one.
        bytes32 foreign = euint8.unwrap(vault.eUint8()) ^ bytes32(uint256(1) << 16);
        uint64 foreignChainId = uint64(block.chainid) ^ 1;
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = foreign;
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorHandleChainIdMismatch.selector,
                foreign,
                foreignChainId,
                uint64(block.chainid)
            )
        );
        this.decryptExternally(handles, address(vault), keypair, permit);
    }

    // [!endregion handleChainIdMismatch]

    // [!region unsupportedFheType]
    function test_aHandleOfATypeThatDoesNotDecryptIsRefused() public {
        // The type of a handle is its byte 30: 0xff names no type.
        bytes32 untyped = euint8.unwrap(vault.eUint8()) | bytes32(uint256(0xff) << 8);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = untyped;
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(ICleartextErrors.CleartextErrorUnsupportedFheType.selector, untyped, uint8(0xff))
        );
        this.decryptExternally(handles, address(vault), keypair, permit);
    }

    // [!endregion unsupportedFheType]

    // [!region maxDecryptionRequestBitSizeExceeded]
    function test_aRequestAboveTheMaximumBitSizeIsRefused() public {
        // Nine 256-bit values: 2304 bits, above the 2048 of one request.
        bytes32[] memory handles = new bytes32[](9);
        for (uint256 i = 0; i < handles.length; i++) {
            handles[i] = euint256.unwrap(vault.eUint256());
        }
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorMaxDecryptionRequestBitSizeExceeded.selector, MAX_REQUEST_BITS, 9 * 256
            )
        );
        this.decryptExternally(handles, address(vault), keypair, permit);
    }

    // [!endregion maxDecryptionRequestBitSizeExceeded]

    // ----- The signature of the permit -----

    function test_aPermitWithAMalformedSignatureIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);
        permit.signature = new bytes(64);

        vm.expectRevert(abi.encodeWithSelector(MALFORMED_SIGNATURE));
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!region invalidUserDecryptSignature]
    function test_aPermitSignedByAnotherAccountIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);
        // Alice signed it; it claims Bob.
        permit.signerAddress = bob;

        vm.expectRevert(abi.encodeWithSelector(ICleartextErrors.CleartextErrorInvalidUserDecryptSignature.selector));
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion invalidUserDecryptSignature]

    // ----- The contract of each handle -----

    // [!region contractAddressNotAuthorized]
    function test_aContractThatThePermitDoesNotListIsRefused() public {
        euint8 value = vault.eUint8();
        // The permit lists `vault` only; the request names `otherVault`.
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorContractAddressNotAuthorized.selector, address(otherVault)
            )
        );
        this.decryptExternally(value, address(otherVault), keypair, permit);
    }

    // [!endregion contractAddressNotAuthorized]

    // ----- The ACL -----

    // [!region userNotAuthorizedForDecrypt]
    /// An account that holds no permission on the value.
    function test_aUserWithoutAPermissionIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        // Bob signs for himself, but only Alice may read the value.
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorUserNotAuthorizedForDecrypt.selector, euint8.unwrap(value), bob
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion userNotAuthorizedForDecrypt]

    // [!region contractNotAuthorizedForDecrypt]
    function test_aContractWithoutAPermissionIsRefused() public {
        euint8 value = vault.eUint8();
        // `otherVault` never received a permission on the value of `vault`.
        address[] memory contracts = new address[](1);
        contracts[0] = address(otherVault);
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorContractNotAuthorizedForDecrypt.selector,
                euint8.unwrap(value),
                address(otherVault)
            )
        );
        this.decryptExternally(value, address(otherVault), keypair, permit);
    }

    // [!endregion contractNotAuthorizedForDecrypt]

    // ----- The transport key -----

    function test_aTransportKeyShorterThan32BytesIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = TransportKeypair({publicKey: new bytes(31), privateKey: new bytes(32)});
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 1 days);

        vm.expectRevert(abi.encodeWithSelector(PUBLIC_KEY_TOO_SHORT, uint256(31)));
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // ----- Delegated user decryption: a permit with a delegator -----

    function test_aDelegatedPermitThatListsTheDelegatorAmongItsContractsIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](2);
        contracts[0] = address(vault);
        contracts[1] = alice;
        TransportKeypair memory keypair = generateTransportKeypair();
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days, alice);

        vm.expectRevert(
            abi.encodeWithSelector(ICleartextErrors.CleartextErrorAccountInContractAddresses.selector, alice)
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!region handleNotDelegatedForUserDecryption]
    /// A delegate acting for a delegator who never delegated.
    function test_aDelegateWithoutADelegationIsRefused() public {
        euint8 value = vault.eUint8();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);
        TransportKeypair memory keypair = generateTransportKeypair();
        // Bob signs for Alice, the delegator, but Alice never delegated to Bob.
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days, alice);

        vm.expectRevert(
            abi.encodeWithSelector(
                ICleartextErrors.CleartextErrorHandleNotDelegatedForUserDecryption.selector,
                euint8.unwrap(value),
                address(vault),
                alice,
                bob
            )
        );
        this.decryptExternally(value, address(vault), keypair, permit);
    }

    // [!endregion handleNotDelegatedForUserDecryption]
}
