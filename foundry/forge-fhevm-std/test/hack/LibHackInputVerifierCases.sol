// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibHack} from "../../pkg/src/_private/LibHack.sol";
import {LibHostUpgradeCode} from "../../pkg/src/_host/LibHostUpgradeCode.sol";
import {FhevmHostContracts} from "../../pkg/src/_host/_internal/LocalHostBytecode.sol";

/// `FHEVMExecutor.ContextUserInputs`, the same two fields in v14 and the next generation.
struct ContextUserInputs {
    address userAddress;
    address contractAddress;
}

/// The `InputVerifier` functions the cases call: the swapped code is always the v14 one.
interface IInputVerifierV14 {
    function eip712Domain()
        external
        view
        returns (
            bytes1 fields,
            string memory name,
            string memory version,
            uint256 chainId,
            address verifyingContract,
            bytes32 salt,
            uint256[] memory extensions
        );
    function getCoprocessorSigners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    function isSigner(address account) external view returns (bool);
    function getVersion() external pure returns (string memory);
    function verifyInput(ContextUserInputs memory context, bytes32 inputHandle, bytes memory inputProof)
        external
        returns (bytes32);
    function reinitializeV2(address[] memory newSignersSet, uint256 threshold) external;
    function initializeFromEmptyProxy(
        address verifyingContractSource,
        uint64 chainIdSource,
        address[] calldata initialSigners,
        uint256 initialThreshold
    ) external;
}

/// The executor's input entry, the same in v14 and the next generation (`FheType` is a `uint8` in the ABI).
interface IExecutorInput {
    function verifyInput(bytes32 inputHandle, address userAddress, bytes memory inputProof, uint8 inputType)
        external
        returns (bytes32);
}

interface IOwned {
    function owner() external view returns (address);
}

/**
 * THE COPROCESSOR HALF, END TO END: after LibHack swaps the v14 `InputVerifier` into the chain's proxy and sets the
 * library's coprocessor signers, an input that those signers sign passes the chain's own `FHEVMExecutor`, and one
 * that they do not sign is refused. This is check 2 of the fork-time self-check (`LibHackCheck`),
 * without fork or wrapper.
 *
 * NO FALSE PASS. Every input goes through the executor's `verifyInput`, called by a dapp (this contract), never
 * to the `InputVerifier` proxy directly: a direct call would pass on a stack whose executor calls another verifier.
 * `test_aSwapOfAProxyTheExecutorDoesNotCallIsRefused` builds that stack.
 *
 * The proof is built here from the EIP-712 definition, independently of the library's encrypt code:
 * `numHandles (1 byte) ‖ numSigners (1 byte) ‖ handles (32 each) ‖ signatures (65 each, r ‖ s ‖ v) ‖ extraData`,
 * signing `CiphertextVerification(bytes32[] ctHandles,address userAddress,address contractAddress,
 * uint256 contractChainId,bytes extraData)` under the `InputVerifier`'s cross-chain domain.
 */
abstract contract LibHackInputVerifierCases is TestFhevm {
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant CIPHERTEXT_VERIFICATION_TYPEHASH = keccak256(
        "CiphertextVerification(bytes32[] ctHandles,address userAddress,address contractAddress,uint256 contractChainId,bytes extraData)"
    );
    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    bytes32 internal constant INITIALIZABLE_STORAGE =
        0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    uint256 internal constant SIGNER_COUNT = 3;
    uint256 internal constant THRESHOLD = 2;
    /// `euint64`.
    uint8 internal constant UINT64 = 5;

    function _inputVerifier() internal view virtual returns (address);
    function _executor() internal view virtual returns (address);
    function _acl() internal view virtual returns (address);
    function _roles() internal view virtual returns (address[10] memory);
    /// The private key of one of the chain's coprocessor signers, as listed before the swap.
    function _chainSignerKey(address signer) internal view virtual returns (uint256);

    address[] internal signers;
    uint256[] internal keys;
    address[] internal chainSigners;
    address internal user = makeAddr("libhack-input-user");

    /// Swaps the v14 `InputVerifier` in and sets three fresh signers, threshold 2.
    function _swap() internal returns (address implementation) {
        _newSigners();
        chainSigners = IInputVerifierV14(_inputVerifier()).getCoprocessorSigners();
        implementation = LibHack.swapInputVerifier(_inputVerifier(), _roles(), signers, THRESHOLD);
    }

    function _newSigners() internal {
        for (uint256 i = 0; i < SIGNER_COUNT; i++) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("libhack-coprocessor-", vm.toString(i)));
            signers.push(a);
            keys.push(k);
        }
    }

    // -- What the swapped InputVerifier reads ------------------------------------------------------------------

    function test_theSwappedInputVerifierReadsTheNewSignersAndKeepsTheDomain() public {
        IInputVerifierV14 iv = IInputVerifierV14(_inputVerifier());
        (, string memory name, string memory version, uint256 chainId, address verifyingContract,,) = iv.eip712Domain();

        address implementation = _swap();

        assertEq(address(uint160(uint256(vm.load(_inputVerifier(), IMPLEMENTATION_SLOT)))), implementation, "slot");
        assertEq(iv.getVersion(), "InputVerifier v0.2.0", "the swapped code");
        _assertSigners(iv.getCoprocessorSigners(), signers);
        assertEq(iv.getThreshold(), THRESHOLD, "getThreshold");
        for (uint256 i = 0; i < SIGNER_COUNT; i++) {
            assertTrue(iv.isSigner(signers[i]), "isSigner(new)");
        }
        for (uint256 i = 0; i < chainSigners.length; i++) {
            assertFalse(iv.isSigner(chainSigners[i]), "isSigner(chain's)");
        }
        (, string memory name2, string memory version2, uint256 chainId2, address verifyingContract2,,) =
            iv.eip712Domain();
        assertEq(name2, name, "domain name");
        assertEq(version2, version, "domain version");
        assertEq(chainId2, chainId, "domain chainId");
        assertEq(verifyingContract2, verifyingContract, "domain verifyingContract");
    }

    /// The proxy keeps the chain's initialized version, at or above the swapped code's reinitializer (3): nobody
    /// can run `reinitializeV2` on it.
    function test_theSwappedCodeCannotBeReinitialized() public {
        _swap();
        vm.prank(IOwned(_acl()).owner());
        vm.expectRevert(abi.encodeWithSignature("InvalidInitialization()"));
        IInputVerifierV14(_inputVerifier()).reinitializeV2(signers, 1);
    }

    // -- What the chain's executor accepts and refuses ----------------------------------------------------------

    function test_anInputSignedByTheNewSignersPassesTheExecutor() public {
        _swap();
        (bytes32 handle, bytes memory proof) = _input(user, address(this), _keys(0, 1), 1);

        assertEq(IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64), handle);
    }

    function test_anyThresholdSizedSubsetPasses() public {
        _swap();
        (bytes32 handle, bytes memory proof) = _input(user, address(this), _keys(2, 0), 2);

        assertEq(IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64), handle);
    }

    function test_oneSignatureShortIsRefused() public {
        _swap();
        uint256[] memory one = new uint256[](1);
        one[0] = keys[0];
        (bytes32 handle, bytes memory proof) = _input(user, address(this), one, 3);

        vm.expectRevert(abi.encodeWithSignature("SignatureThresholdNotReached(uint256)", uint256(1)));
        IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64);
    }

    function test_aKeyThatIsNotASignerIsRefused() public {
        _swap();
        (address stranger, uint256 strangerKey) = makeAddrAndKey("libhack-coprocessor-stranger");
        uint256[] memory signing = new uint256[](2);
        signing[0] = strangerKey;
        signing[1] = keys[0];
        (bytes32 handle, bytes memory proof) = _input(user, address(this), signing, 4);

        vm.expectRevert(abi.encodeWithSignature("InvalidSigner(address)", stranger));
        IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64);
    }

    /// The chain's own coprocessors no longer count: a proof they sign is refused by the first one's address.
    function test_aProofByTheChainsFormerSignersIsRefused() public {
        _swap();
        uint256[] memory former = new uint256[](chainSigners.length);
        for (uint256 i = 0; i < former.length; i++) {
            former[i] = _chainSignerKey(chainSigners[i]);
        }
        (bytes32 handle, bytes memory proof) = _input(user, address(this), former, 5);

        vm.expectRevert(abi.encodeWithSignature("InvalidSigner(address)", chainSigners[0]));
        IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64);
    }

    /// The proof is bound to the user: presented for another user, it recovers other addresses.
    function test_anInputForAnotherUserIsRefused() public {
        _swap();
        (bytes32 handle, bytes memory proof) = _input(user, address(this), _keys(0, 1), 6);

        vm.expectPartialRevert(bytes4(keccak256("InvalidSigner(address)")));
        IExecutorInput(_executor()).verifyInput(handle, makeAddr("libhack-input-other-user"), proof, UINT64);
    }

    /// The proof is bound to the dapp: submitted by another contract, it recovers other addresses.
    function test_anInputSubmittedByAnotherContractIsRefused() public {
        _swap();
        (bytes32 handle, bytes memory proof) = _input(user, address(this), _keys(0, 1), 7);

        vm.prank(makeAddr("libhack-input-other-dapp"));
        vm.expectPartialRevert(bytes4(keccak256("InvalidSigner(address)")));
        IExecutorInput(_executor()).verifyInput(handle, user, proof, UINT64);
    }

    // -- A broken stack: no false pass --------------------------------------------------------------------------

    /// BROKEN STACK: the swap lands on a proxy that the executor does not call (here a decoy with the chain's
    /// domain). A direct call to the swapped proxy verifies the input; the executor, which calls the chain's own
    /// `InputVerifier`, refuses it. A check that called the proxy directly would pass on this stack.
    function test_aSwapOfAProxyTheExecutorDoesNotCallIsRefused() public {
        address decoy = _decoyWithTheChainsDomain();
        _newSigners();
        LibHack.swapInputVerifier(decoy, _roles(), signers, THRESHOLD);
        (bytes32 handle, bytes memory proof) = _input(user, address(this), _keys(0, 1), 8);

        // The shortcut passes...
        assertEq(
            IInputVerifierV14(decoy)
                .verifyInput(ContextUserInputs({userAddress: user, contractAddress: address(this)}), handle, proof),
            handle,
            "a direct call to the swapped proxy"
        );
        // ...the path a test takes does not. The chain's own verifier refuses by an error of its own (v14:
        // `InvalidSigner`; main: `SignatureThresholdNotReached`), and a future one may have another: what matters
        // is that the input is not accepted.
        (bool accepted,) = _executor().call(abi.encodeCall(IExecutorInput.verifyInput, (handle, user, proof, UINT64)));
        assertFalse(accepted, "the executor accepted an input its own verifier never saw signed");
    }

    /// A second `InputVerifier` proxy with the chain's EIP-712 domain, so that the same proof verifies on it.
    function _decoyWithTheChainsDomain() internal returns (address decoy) {
        (,,, uint256 chainId, address verifyingContract,,) = IInputVerifierV14(_inputVerifier()).eip712Domain();
        bytes memory code = LibHostUpgradeCode.creationCodeFor(FhevmHostContracts.InputVerifier, _roles());
        address implementation;
        assembly {
            implementation := create(0, add(code, 0x20), mload(code))
        }
        decoy = address(new ERC1967Proxy(implementation, ""));
        vm.store(decoy, INITIALIZABLE_STORAGE, bytes32(uint256(1)));
        address[] memory placeholder = new address[](1);
        placeholder[0] = makeAddr("libhack-decoy-signer");
        vm.prank(IOwned(_acl()).owner());
        // forge-lint: disable-next-line(unsafe-typecast)
        IInputVerifierV14(decoy).initializeFromEmptyProxy(verifyingContract, uint64(chainId), placeholder, 1);
    }

    // -- Input building -----------------------------------------------------------------------------------------

    /// One `euint64` handle at index 0, for this chain, and its proof signed by `signingKeys`. `salt` makes each
    /// input fresh: the `InputVerifier` caches a verified proof for the rest of the transaction.
    function _input(address userAddress, address contractAddress, uint256[] memory signingKeys, uint256 salt)
        internal
        view
        returns (bytes32 handle, bytes memory proof)
    {
        handle = _handle(keccak256(abi.encode("libhack-input", salt)), 0, UINT64);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = handle;
        bytes memory extraData = hex"00";

        bytes32 digest = _digest(handles, userAddress, contractAddress, extraData);
        bytes memory signatures;
        for (uint256 i = 0; i < signingKeys.length; i++) {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(signingKeys[i], digest);
            signatures = abi.encodePacked(signatures, r, s, v);
        }
        // forge-lint: disable-next-line(unsafe-typecast)
        proof = abi.encodePacked(uint8(handles.length), uint8(signingKeys.length), handle, signatures, extraData);
    }

    /// `hash[0:21] ‖ index[21] ‖ chainId[22:30] ‖ type[30] ‖ version[31]`, version 0.
    function _handle(bytes32 seed, uint8 index, uint8 fheType) internal view returns (bytes32) {
        uint256 h = uint256(seed) & ~uint256(type(uint88).max);
        h |= uint256(index) << 80;
        h |= uint256(uint64(block.chainid)) << 16;
        h |= uint256(fheType) << 8;
        return bytes32(h);
    }

    function _digest(bytes32[] memory handles, address userAddress, address contractAddress, bytes memory extraData)
        internal
        view
        returns (bytes32)
    {
        (, string memory name, string memory version, uint256 chainId, address verifyingContract,,) =
            IInputVerifierV14(_inputVerifier()).eip712Domain();
        bytes32 domainSeparator = keccak256(
            abi.encode(DOMAIN_TYPEHASH, keccak256(bytes(name)), keccak256(bytes(version)), chainId, verifyingContract)
        );
        bytes32 structHash = keccak256(
            abi.encode(
                CIPHERTEXT_VERIFICATION_TYPEHASH,
                keccak256(abi.encodePacked(handles)),
                userAddress,
                contractAddress,
                block.chainid,
                keccak256(extraData)
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
    }

    function _keys(uint256 first, uint256 second) internal view returns (uint256[] memory out) {
        out = new uint256[](2);
        out[0] = keys[first];
        out[1] = keys[second];
    }

    function _assertSigners(address[] memory actual, address[] memory expected) internal pure {
        assertEq(actual.length, expected.length, "signer count");
        for (uint256 i = 0; i < expected.length; i++) {
            assertEq(actual[i], expected[i], "signer");
        }
    }
}
