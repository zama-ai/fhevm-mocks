// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm, Plaintexts} from "../../pkg/src/TestFhevm.sol";
import {FHEVM_TESTNET_GROUP} from "../../pkg/src/StdFhevmChains.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";
import {
    ebool,
    euint8,
    euint16,
    euint32,
    euint64,
    euint128,
    euint256,
    eaddress,
    externalEbool,
    externalEuint8,
    externalEuint16,
    externalEuint32,
    externalEuint64,
    externalEuint128,
    externalEuint256,
    externalEaddress
} from "encrypted-types/EncryptedTypes.sol";
import {SpecDapp} from "./contracts/SpecDapp.sol";

/// Shared helpers of the spec tests (catalog "Spec cases"). Black-box: only the public API, the shared fixtures, and
/// the private hooks named in api-agents.md (each use says so).
abstract contract SpecBase is TestFhevm {
    /// The user of every flow. Its key follows forge-std's `makeAddrAndKey(label)`, so that the wallet-label
    /// credential and the private-key credential name the same account (assumption: the SDK derives a wallet label's
    /// key the same way; the spec does not say).
    string internal constant SPEC_USER_LABEL = "spec-user";

    address internal specUser;
    uint256 internal specUserKey;

    /// Values of the mixed-type fixture (one per FHE type).
    bool internal constant MIX_BOOL = true;
    uint8 internal constant MIX_U8 = 0xAB;
    uint16 internal constant MIX_U16 = 0xBEEF;
    uint32 internal constant MIX_U32 = 0xDEADBEEF;
    uint64 internal constant MIX_U64 = 1_000_000_000_000_000_007;
    uint128 internal constant MIX_U128 = (uint128(1) << 100) + 7;
    uint256 internal constant MIX_U256 = (uint256(1) << 200) + 9;
    address internal constant MIX_ADDR = address(uint160(0xC0FFEE00));

    struct Mixed {
        ebool b;
        euint8 u8;
        euint16 u16;
        euint32 u32;
        euint64 u64;
        euint128 u128;
        euint256 u256;
        eaddress ad;
    }

    function setUp() public virtual override {
        super.setUp();
        (specUser, specUserKey) = makeAddrAndKey(SPEC_USER_LABEL);
    }

    // =================================================================== dApp on the current stack

    function _specDeployDapp() internal returns (SpecDapp) {
        FhevmProtocolConfig memory p = fhevm.protocol();
        return new SpecDapp(p.acl, p.executor, p.kmsVerifier);
    }

    function _specInBool(SpecDapp d, bool v) internal returns (ebool r) {
        (externalEbool x, bytes memory proof) = encryptBool(v, address(d), specUser);
        vm.prank(specUser);
        r = d.inBool(x, proof);
    }

    function _specIn8(SpecDapp d, uint8 v) internal returns (euint8 r) {
        (externalEuint8 x, bytes memory proof) = encryptUint8(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in8(x, proof);
    }

    function _specIn16(SpecDapp d, uint16 v) internal returns (euint16 r) {
        (externalEuint16 x, bytes memory proof) = encryptUint16(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in16(x, proof);
    }

    function _specIn32(SpecDapp d, uint32 v) internal returns (euint32 r) {
        (externalEuint32 x, bytes memory proof) = encryptUint32(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in32(x, proof);
    }

    function _specIn64(SpecDapp d, uint64 v) internal returns (euint64 r) {
        (externalEuint64 x, bytes memory proof) = encryptUint64(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in64(x, proof);
    }

    function _specIn128(SpecDapp d, uint128 v) internal returns (euint128 r) {
        (externalEuint128 x, bytes memory proof) = encryptUint128(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in128(x, proof);
    }

    function _specIn256(SpecDapp d, uint256 v) internal returns (euint256 r) {
        (externalEuint256 x, bytes memory proof) = encryptUint256(v, address(d), specUser);
        vm.prank(specUser);
        r = d.in256(x, proof);
    }

    function _specInAddr(SpecDapp d, address v) internal returns (eaddress r) {
        (externalEaddress x, bytes memory proof) = encryptAddress(v, address(d), specUser);
        vm.prank(specUser);
        r = d.inAddr(x, proof);
    }

    /// One handle per FHE type, each encrypted by forge-fhevm-std, taken in by the dApp (allowed to the dApp and to
    /// `specUser`), and made publicly decryptable.
    function _specMixed(SpecDapp d) internal returns (Mixed memory m) {
        m.b = _specInBool(d, MIX_BOOL);
        m.u8 = _specIn8(d, MIX_U8);
        m.u16 = _specIn16(d, MIX_U16);
        m.u32 = _specIn32(d, MIX_U32);
        m.u64 = _specIn64(d, MIX_U64);
        m.u128 = _specIn128(d, MIX_U128);
        m.u256 = _specIn256(d, MIX_U256);
        m.ad = _specInAddr(d, MIX_ADDR);
        d.pubBool(m.b);
        d.pub8(m.u8);
        d.pub16(m.u16);
        d.pub32(m.u32);
        d.pub64(m.u64);
        d.pub128(m.u128);
        d.pub256(m.u256);
        d.pubAddr(m.ad);
    }

    /// The handles of `m`, in the fixture's order, first `n` (1 to 8).
    function _specMixedHandles(Mixed memory m, uint256 n) internal pure returns (bytes32[] memory hs) {
        bytes32[8] memory all = [
            ebool.unwrap(m.b),
            euint8.unwrap(m.u8),
            euint16.unwrap(m.u16),
            euint32.unwrap(m.u32),
            euint64.unwrap(m.u64),
            euint128.unwrap(m.u128),
            euint256.unwrap(m.u256),
            eaddress.unwrap(m.ad)
        ];
        hs = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            hs[i] = all[i];
        }
    }

    /// Asserts that each of the first `n` handles of `m` decrypts, in `p`, to the cleartext its stack recorded.
    function _specAssertMixedDecrypted(Plaintexts memory p, Mixed memory m, uint256 n) internal {
        assertEq(p.plaintext(m.b), plaintextOf(m.b), "ebool plaintext != recorded cleartext");
        assertEq(p.plaintext(m.u8), plaintextOf(m.u8), "euint8 plaintext != recorded cleartext");
        if (n > 2) assertEq(p.plaintext(m.u16), plaintextOf(m.u16), "euint16 plaintext != recorded cleartext");
        if (n > 3) assertEq(p.plaintext(m.u32), plaintextOf(m.u32), "euint32 plaintext != recorded cleartext");
        if (n > 4) assertEq(p.plaintext(m.u64), plaintextOf(m.u64), "euint64 plaintext != recorded cleartext");
        if (n > 5) assertEq(p.plaintext(m.u128), plaintextOf(m.u128), "euint128 plaintext != recorded cleartext");
        if (n > 6) assertEq(p.plaintext(m.u256), plaintextOf(m.u256), "euint256 plaintext != recorded cleartext");
        if (n > 7) assertEq(p.plaintext(m.ad), plaintextOf(m.ad), "eaddress plaintext != recorded cleartext");
    }

    // =================================================================== refusals ([R-REFUSE-BY-NAME])

    /// Observable of a refusal: a revert with non-empty error data. The text is not asserted ([W-WRONG-REMEDY]).
    function _specAssertRefused(bool ok, bytes memory err, string memory what) internal pure {
        assertFalse(ok, string.concat(what, ": expected a refusal, the call returned"));
        assertGt(err.length, 0, string.concat(what, ": refused with empty error data (unnamed)"));
    }

    function _specCreateSelectForkRefused(FhevmChain memory c, uint256 blockNumber, string memory what) internal {
        try fhevm.createSelectFork(c, blockNumber) returns (uint256) {
            _specAssertRefused(true, "", what);
        } catch (bytes memory err) {
            _specAssertRefused(false, err, what);
        }
    }

    function _specSelectForkRefused(uint256 forkId, string memory what) internal {
        try fhevm.selectFork(forkId) {
            _specAssertRefused(true, "", what);
        } catch (bytes memory err) {
            _specAssertRefused(false, err, what);
        }
    }

    /// Runs one SDK entry (an external self-call to a `specX…` wrapper) and asserts it is refused.
    function _specEntryRefused(bytes memory entryCall, string memory what) internal {
        (bool ok, bytes memory err) = address(this).call(entryCall);
        _specAssertRefused(ok, err, what);
    }

    // =================================================================== SDK entries as external calls
    // (an internal SDK function cannot be caught; these wrappers make it an external call of the test contract)

    function specXEncryptUint64(uint64 v, address contractAddress, address userAddress) external returns (bytes32) {
        (externalEuint64 x,) = encryptUint64(v, contractAddress, userAddress);
        return externalEuint64.unwrap(x);
    }

    function specXPlaintextOf64(euint64 h) external returns (uint64) {
        return plaintextOf(h);
    }

    function specXDecryptPublicArray(bytes32[] calldata handles) external returns (Plaintexts memory) {
        return decryptPublic(handles);
    }

    function specXSetDefaultFhevmGroup(string calldata chainAlias, string calldata fhevmGroup) external {
        setDefaultFhevmGroup(chainAlias, fhevmGroup);
    }

    // public decryption, typed
    function specXDecPubBool(ebool h) external returns (bool) {
        return decryptPublic(h);
    }

    function specXDecPub8(euint8 h) external returns (uint8) {
        return decryptPublic(h);
    }

    function specXDecPub16(euint16 h) external returns (uint16) {
        return decryptPublic(h);
    }

    function specXDecPub32(euint32 h) external returns (uint32) {
        return decryptPublic(h);
    }

    function specXDecPub64(euint64 h) external returns (uint64) {
        return decryptPublic(h);
    }

    function specXDecPub128(euint128 h) external returns (uint128) {
        return decryptPublic(h);
    }

    function specXDecPub256(euint256 h) external returns (uint256) {
        return decryptPublic(h);
    }

    function specXDecPubAddr(eaddress h) external returns (address) {
        return decryptPublic(h);
    }

    // public decryption with signatures, typed
    function specXDecPubSigBool(ebool h) external returns (bool, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig8(euint8 h) external returns (uint8, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig16(euint16 h) external returns (uint16, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig32(euint32 h) external returns (uint32, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig64(euint64 h) external returns (uint64, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig128(euint128 h) external returns (uint128, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSig256(euint256 h) external returns (uint256, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    function specXDecPubSigAddr(eaddress h) external returns (address, bytes memory) {
        return decryptPublicWithSignatures(h);
    }

    // public decryption, several handles
    function specXDecPub2(bytes32 a, bytes32 b) external returns (Plaintexts memory) {
        return decryptPublic(a, b);
    }

    function specXDecPub3(bytes32 a, bytes32 b, bytes32 c) external returns (Plaintexts memory) {
        return decryptPublic(a, b, c);
    }

    function specXDecPub4(bytes32 a, bytes32 b, bytes32 c, bytes32 e) external returns (Plaintexts memory) {
        return decryptPublic(a, b, c, e);
    }

    function specXDecPub5(bytes32 a, bytes32 b, bytes32 c, bytes32 e, bytes32 f) external returns (Plaintexts memory) {
        return decryptPublic(a, b, c, e, f);
    }

    function specXDecPubBytes(bytes calldata abiEncryptedValues) external returns (Plaintexts memory) {
        return decryptPublic(abiEncryptedValues);
    }

    function specXDecPubSigArray(bytes32[] calldata handles) external returns (Plaintexts memory, bytes memory) {
        return decryptPublicWithSignatures(handles);
    }

    // =================================================================== shared flows

    /// M-062 flow, one function per FHE type; `_specPublicDecryptWithSignaturesAllTypes` runs all eight.
    function _specCheckSigsOne(SpecDapp d, bytes32 h, bytes memory cleartexts, bytes memory proof) internal {
        bytes32[] memory hs = new bytes32[](1);
        hs[0] = h;
        d.checkSigs(hs, cleartexts, proof);
    }

    function _specPubSigBool(SpecDapp d) internal {
        ebool h = _specInBool(d, true);
        d.pubBool(h);
        try this.specXDecPubSigBool(h) returns (bool clear, bytes memory proof) {
            _specCheckSigsOne(d, ebool.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "ebool: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig8(SpecDapp d) internal {
        euint8 h = _specIn8(d, 0xA5);
        d.pub8(h);
        try this.specXDecPubSig8(h) returns (uint8 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint8.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint8: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig16(SpecDapp d) internal {
        euint16 h = _specIn16(d, 0xBEEF);
        d.pub16(h);
        try this.specXDecPubSig16(h) returns (uint16 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint16.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint16: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig32(SpecDapp d) internal {
        euint32 h = _specIn32(d, 0xDEADBEEF);
        d.pub32(h);
        try this.specXDecPubSig32(h) returns (uint32 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint32.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint32: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig64(SpecDapp d) internal {
        euint64 h = _specIn64(d, 0x1122334455667788);
        d.pub64(h);
        try this.specXDecPubSig64(h) returns (uint64 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint64.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint64: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig128(SpecDapp d) internal {
        euint128 h = _specIn128(d, MIX_U128);
        d.pub128(h);
        try this.specXDecPubSig128(h) returns (uint128 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint128.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint128: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSig256(SpecDapp d) internal {
        euint256 h = _specIn256(d, MIX_U256);
        d.pub256(h);
        try this.specXDecPubSig256(h) returns (uint256 clear, bytes memory proof) {
            _specCheckSigsOne(d, euint256.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "euint256: clear != recorded cleartext");
        } catch {}
    }

    function _specPubSigAddr(SpecDapp d) internal {
        eaddress h = _specInAddr(d, MIX_ADDR);
        d.pubAddr(h);
        try this.specXDecPubSigAddr(h) returns (address clear, bytes memory proof) {
            _specCheckSigsOne(d, eaddress.unwrap(h), abi.encode(clear), proof);
            assertEq(clear, plaintextOf(h), "eaddress: clear != recorded cleartext");
        } catch {}
    }

    function _specPublicDecryptWithSignaturesAllTypes(SpecDapp d) internal {
        _specPubSigBool(d);
        _specPubSig8(d);
        _specPubSig16(d);
        _specPubSig32(d);
        _specPubSig64(d);
        _specPubSig128(d);
        _specPubSig256(d);
        _specPubSigAddr(d);
    }

    /// M-061 flow: compute h0 = 11; snapshot; compute r1; revert; encrypt + fromExternal + add.
    function _specSnapshotFlow(SpecDapp d) internal {
        euint64 h0 = _specIn64(d, 11);
        uint256 s = fhevm.snapshotState();
        euint64 a1 = _specIn64(d, 1);
        euint64 b1 = _specIn64(d, 2);
        try d.add64(a1, b1) returns (euint64) {} catch {}
        fhevm.revertToState(s);

        // After the revert: [R-SDK-PROOFS] promises fromExternal succeeds (a revert fails the test).
        euint64 a2 = _specIn64(d, 30);
        euint64 b2 = _specIn64(d, 12);
        try d.add64(a2, b2) returns (euint64 r2) {
            assertEq(plaintextOf(r2), 42, "sum after revertToState != 42");
        } catch {}
        assertEq(plaintextOf(h0), 11, "cleartext of a handle computed before the snapshot is lost");
    }

    // =================================================================== chains and forks

    /// A deep copy of a chain entry (a memory struct assignment is a reference).
    function _specCopy(FhevmChain memory c) internal pure returns (FhevmChain memory) {
        return abi.decode(abi.encode(c), (FhevmChain));
    }

    function _specSkip(string memory reason) internal {
        vm.skip(true, reason);
    }

    /// Arbitrum, a chain with no FHEVM protocol, as `cleartextChain("arbitrum")` (R_empty). Needs `ARBITRUM_RPC_URL`.
    function _specArbitrum() internal returns (bool live, FhevmChain memory c, uint256 blockNumber) {
        if (!ForkBlocks.enabled("arbitrum")) {
            _specSkip("no RPC URL for arbitrum (set ARBITRUM_RPC_URL) or FHEVM_SKIP_RPC_TESTS set");
            return (false, c, 0);
        }
        c = ForkBlocks.withPrivateRpc(cleartextChain("arbitrum"), "arbitrum");
        blockNumber = ForkBlocks.pinnedOrRecent(c.rpcUrl, "ARBITRUM_FORK_BLOCK");
        live = true;
    }

    /// The Sepolia `testnet` entry and a recent block (or `SEPOLIA_FORK_BLOCK`).
    function _specSepolia() internal returns (bool live, FhevmChain memory c, uint256 blockNumber) {
        if (!ForkBlocks.enabled("sepolia")) {
            _specSkip("no RPC URL for sepolia or FHEVM_SKIP_RPC_TESTS set");
            return (false, c, 0);
        }
        c = ForkBlocks.withPrivateRpc(getFhevmChain(FHEVM_TESTNET_GROUP, "sepolia"), "sepolia");
        blockNumber = ForkBlocks.pinnedOrRecent(c.rpcUrl, "SEPOLIA_FORK_BLOCK");
        live = true;
    }

    /// Whether an archive endpoint is configured for `chainAlias` (block 1 is out of reach of the public endpoints).
    function _specArchive(string memory chainAlias, string memory envName) internal returns (bool) {
        if (!ForkBlocks.enabled(chainAlias) || bytes(vm.envOr(envName, string(""))).length == 0) {
            _specSkip(string.concat("needs an archive RPC in ", envName, " (or FHEVM_SKIP_RPC_TESTS set)"));
            return false;
        }
        return true;
    }

    /// The chain id an RPC endpoint reports (`eth_chainId`), read without forking.
    function _specRpcChainId(string memory rpcUrl) internal returns (uint256 id) {
        bytes memory raw = vm.rpc(rpcUrl, "eth_chainId", "[]");
        for (uint256 i = 0; i < raw.length; i++) {
            id = (id << 8) | uint256(uint8(raw[i]));
        }
    }

    function _specSameString(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }
}
