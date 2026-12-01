// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {euint8, euint32, eaddress} from "encrypted-types/EncryptedTypes.sol";

import {
    TestFhevm,
    EncryptedInput,
    Plaintexts,
    SignedDecryptionPermit,
    TransportKeypair
} from "../../../pkg/src/TestFhevm.sol";
import {ACL_ADDRESS, ICleartextACL} from "../../../pkg/src/_host/ForgeFhevmDeploy.sol";
import {UserVault} from "../../decryptUser/UserVault.sol";

/// @notice The examples of the `decrypt` reference pages: quoted from their regions. Each test stores
///         values that only `alice` may read, then reads them back.
contract DecryptExample is TestFhevm {
    UserVault internal vault;
    address internal alice;
    uint256 internal aliceKey;

    function setUp() public override {
        super.setUp();
        vault = new UserVault();
        (alice, aliceKey) = makeAddrAndKey("alice");

        EncryptedInput memory input =
            encryptValues(tvUint8(255), tvUint32(70_000), tvAddress(alice), address(vault), alice);
        vm.startPrank(alice);
        vault.setEUint8(input.externalEuint8At(0), input.inputProof(), alice);
        vault.setEUint32(input.externalEuint32At(1), input.inputProof(), alice);
        vault.setEAddress(input.externalEaddressAt(2), input.inputProof(), alice);
        vm.stopPrank();
    }

    // [!region byLabel]
    function test_decryptAsALabelledWallet() public {
        // "alice" is the wallet of makeAddrAndKey("alice"): the account the vault allowed.
        uint32 clear = decrypt(vault.eUint32(), address(vault), "alice");

        assertEq(clear, 70_000);
    }

    // [!endregion byLabel]

    // [!region byKey]
    function test_decryptWithAPrivateKey() public {
        uint8 clear = decrypt(vault.eUint8(), address(vault), aliceKey);

        assertEq(clear, 255);
    }

    // [!endregion byKey]

    // [!region byPermit]
    function test_decryptWithAKeypairAndAPermit() public {
        TransportKeypair memory keypair = generateTransportKeypair();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);

        // One permit, valid for 7 days, for every value of these contracts that alice may read.
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(aliceKey, keypair, contracts, block.timestamp, 7 days);

        assertEq(decrypt(vault.eUint8(), address(vault), keypair, permit), 255);
        assertEq(decrypt(vault.eAddress(), address(vault), keypair, permit), alice);
    }

    // [!endregion byPermit]

    // [!region array]
    function test_decryptSeveralValuesAtOnce() public {
        bytes32[] memory values = new bytes32[](2);
        values[0] = euint8.unwrap(vault.eUint8());
        values[1] = euint32.unwrap(vault.eUint32());

        Plaintexts memory clears = decrypt(values, address(vault), aliceKey);

        assertEq(clears.uint8At(0), 255);
        assertEq(clears.uint32At(1), 70_000);
    }

    // [!endregion array]

    // [!region positional]
    function test_decryptTwoToFiveValues() public {
        Plaintexts memory clears =
            decrypt(euint8.unwrap(vault.eUint8()), eaddress.unwrap(vault.eAddress()), address(vault), "alice");

        assertEq(clears.uint8At(0), 255);
        assertEq(clears.addressAt(1), alice);
    }

    // [!endregion positional]

    // [!region abiEncoded]
    function test_decryptAnAbiEncodedList() public {
        Plaintexts memory clears =
            decrypt(abi.encode(vault.eUint8(), vault.eUint32(), vault.eAddress()), address(vault), aliceKey);

        assertEq(clears.length(), 3);
        assertEq(clears.uint32At(1), 70_000);
    }

    // [!endregion abiEncoded]

    // [!region delegated]
    function test_decryptAsADelegate() public {
        (address bob, uint256 bobKey) = makeAddrAndKey("bob");
        _aliceDelegatesTo(bob);

        TransportKeypair memory keypair = generateTransportKeypair();
        address[] memory contracts = new address[](1);
        contracts[0] = address(vault);

        // bob signs; the permit names alice, whose access bob reads through.
        SignedDecryptionPermit memory permit =
            signLegacyDecryptionPermit(bobKey, keypair, contracts, block.timestamp, 1 days, alice);

        assertEq(decrypt(vault.eUint32(), address(vault), keypair, permit), 70_000);
    }

    // [!endregion delegated]

    /// alice lets `delegate` read, through the vault, what alice may read, for one day.
    function _aliceDelegatesTo(address delegate) private {
        vm.prank(alice);
        ICleartextACL(ACL_ADDRESS).delegateForUserDecryption(delegate, address(vault), uint64(block.timestamp + 1 days));
    }
}
