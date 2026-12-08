// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {euint32, externalEuint32} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "../../../pkg/src/TestFhevm.sol";
import {FhevmHCUMeter, FhevmProtocolConfig} from "../../../pkg/src/IFhevm.sol";
import {StdFhevmChains} from "../../../pkg/src/StdFhevmChains.sol";
// Private hook (not public API): `useCleartextVerifier` (gap 5, SDK path). The way a fork is prepared is pinned with
// the TEST BUILD's `LibForkPath.pin` (R-N-ENTRY, gap 13): the published engine has no switch (owner, 2026-12-08).
import {_fhevmPrivate} from "../../../pkg/src/_private/FhevmVm.sol";
import {LibForkPath} from "../../../pkg/src/_private/LibForkPath.sol";
import {LibFhevmCanonicalChains} from "../../../pkg/src/_private/LibFhevmCanonicalChains.sol";

/// @notice The test dApp of X-N-DAPP, as public.dApp.abi gives it. `externalEuint32` and `euint32` are bytes32 in
/// the ABI.
interface IDummyNextDApp {
    function getEuint32Of(address account) external view returns (euint32);
    function setClearEuint32(uint32 value, bool makePublic) external returns (euint32);
    function addEuint32(externalEuint32 input, bytes calldata inputProof, uint32 clearValue, bool makePublic) external;
    function dumEuint32(uint32 a, uint32 b, bytes4 selector) external returns (bytes32);
    function addScalarEuint32(uint32 x, bool makePublic) external;
}

/// @notice Shared helper of the blind tests of the stand-in (DUMMY-NEXT-PLAN.md): manifest reading
/// (R-N-ZERO-DEFAULT, R-N-CONFIG, R-N-NO-LEAK), the entry (R-N-ENTRY), the node guards (R-N-NODE-READONLY), the
/// preflight (R-N-PREFLIGHT) and the checks of table D-N shared by the F range and the N range (X-N-MAPPING).
/// @dev Host contract calls go through low-level calls with the signatures of WRAPPER-API.md ("API a wrapper test
/// uses"), so a missing function fails with a named assertion instead of an unnamed revert.
abstract contract DummyNextBase is TestFhevm {
    string internal constant MANIFEST_ENV = "FHEVM_DUMMY_NEXT_MANIFEST_JSON";
    /// @dev ERC-1967 implementation slot, T-IMPL-SLOT of host-contracts spec.
    bytes32 internal constant IMPL_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @dev Cleartexts chosen by the tests (never read from the manifest: the seeded cleartexts are build-only).
    uint32 internal constant VALUE_A = 7;
    uint32 internal constant VALUE_B = 11;
    uint32 internal constant SCALAR_X = 5;
    uint32 internal constant DECLARED = 1000;
    uint32 internal constant TYPE_DEFAULT = 2000;
    uint32 internal constant DUM_A = 3;
    uint32 internal constant DUM_B = 4;

    /// @dev Index of the FHEVMExecutor and of the HCULimit in the host list of `_hostNamesAndAddresses`.
    uint256 internal constant EXECUTOR_INDEX = 1;
    uint256 internal constant HCU_LIMIT_INDEX = 2;
    /// @dev Index of the InputVerifier in the same list.
    uint256 internal constant INPUT_VERIFIER_INDEX = 3;

    /// @dev What a test reads of the host contracts on one fork (X-N-HOST-SET order of `_hostNamesAndAddresses`).
    struct HostReading {
        bytes32[] codeHashes;
        address[] impls;
        bytes32[] implCodeHashes;
        string[] versions;
        address aclOwner;
        address pauserSet;
        address hcuLimit;
    }

    string internal manifest;
    StdFhevmChains.FhevmChain internal entry;
    /// @dev The stand-in's declared topology (`topology.canonical` of the manifest), checked by
    /// `_requireDeclaredTopology`: `lab_canonical` (true) or `lab_noncanonical` (false).
    bool internal canonical;
    /// @dev FP-8 step 1: the mode the fork is prepared in. True (wrapping) for every blind test; a swap-mode
    /// subclass sets it false in its constructor. Wrap-only asserts below are guarded on it, with the swap
    /// counterpart in the other branch.
    bool internal wrapMode = true;
    IDummyNextDApp internal dApp;
    address internal seedF;
    address internal seedN;
    mapping(uint256 blockNumber => uint256 forkId) internal rawForkAt;

    // ---------------------------------------------------------------------------------------------------------------
    // Scenario lists (R-N-CONFIG: a test names the scenarios it applies to)
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev Every scenario of the plan: the rows D-N-BEFORE-D and D-N-AT-F come before D-N-LISTED.
    function _anyScenario() internal pure returns (string[] memory t) {
        t = new string[](12);
        t[0] = "S-N-DUM";
        t[1] = "S-N-ALL-BUMP";
        t[2] = "S-N-REAL-BUMP";
        t[3] = "S-N-DUM-HCU";
        t[4] = "S-N-STORAGE";
        t[5] = "S-N-NEW-REVERT";
        t[6] = "S-N-HCU-PRICE";
        t[7] = "S-N-SIGNER-API";
        t[8] = "S-N-NEW-CONTRACT";
        t[9] = "S-N-NEW-TYPE";
        t[10] = "S-N-PATCH";
        t[11] = "S-N-SILENT";
    }

    /// @dev The scenarios of status `defined`: at B_N a `listed` scenario falls under D-N-LISTED.
    function _definedScenarios() internal pure returns (string[] memory t) {
        t = new string[](7);
        t[0] = "S-N-DUM";
        t[1] = "S-N-ALL-BUMP";
        t[2] = "S-N-REAL-BUMP";
        t[3] = "S-N-DUM-HCU";
        t[4] = "S-N-STORAGE";
        t[5] = "S-N-NEW-REVERT";
        t[6] = "S-N-HCU-PRICE";
    }

    /// @dev Defined scenarios without S-N-NEW-REVERT: a test that calls `addScalarEuint32` at B_N with a scalar of its
    /// own cannot tell whether that scalar is the reverting one of D-N-NEW-REVERT.
    function _definedWithoutNewRevert() internal pure returns (string[] memory t) {
        t = new string[](6);
        t[0] = "S-N-DUM";
        t[1] = "S-N-ALL-BUMP";
        t[2] = "S-N-REAL-BUMP";
        t[3] = "S-N-DUM-HCU";
        t[4] = "S-N-STORAGE";
        t[5] = "S-N-HCU-PRICE";
    }

    /// @dev Defined scenarios with the property `partial-bump` (D-N-PARTIAL): S-N-DUM and S-N-REAL-BUMP.
    function _partialBumpScenarios() internal pure returns (string[] memory t) {
        t = new string[](2);
        t[0] = "S-N-DUM";
        t[1] = "S-N-REAL-BUMP";
    }

    function _sDumOnly() internal pure returns (string[] memory t) {
        t = new string[](1);
        t[0] = "S-N-DUM";
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Entry of every test: R-N-ZERO-DEFAULT, R-N-CONFIG, R-N-ENTRY, R-N-NODE-READONLY
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev Returns false when the test is skipped. Order: R-N-ZERO-DEFAULT, R-N-CONFIG, the RPC skip of the package,
    /// then R-N-ENTRY with the anvil mirror off (R-N-NODE-READONLY) and wrapping on (R-N-ENTRY), all in memory,
    /// before the first fork of any kind (see CATALOG.md, spec gap G-04 on fork drift).
    function _begin(string[] memory appliesTo) internal returns (bool) {
        if (!_beginBare(appliesTo)) return false;
        LibForkPath.pin(address(_fhevmPrivate), wrapMode ? LibForkPath.NEWER : LibForkPath.ENGINE);
        // A fork at B_N is a future protocol: accepted by default, wrapped, once the fork-time self-check passes
        // (owner, 2026-12-08). No setting turns that on.
        return true;
    }

    /// @dev `_begin` without choosing the way: `LibForkPath.pin` is not called.
    function _beginBare(string[] memory appliesTo) internal returns (bool) {
        string memory json = vm.envOr(MANIFEST_ENV, string(""));
        if (bytes(json).length == 0) {
            vm.skip(true, "R-N-ZERO-DEFAULT: FHEVM_DUMMY_NEXT_MANIFEST_JSON is unset or empty");
            return false;
        }
        manifest = json;
        string memory tag = _str(".scenario.tag");
        if (!_contains(appliesTo, tag)) {
            vm.skip(true, string.concat("R-N-CONFIG: this test does not apply to scenario ", tag));
            return false;
        }
        if (vm.envOr("FHEVM_SKIP_RPC_TESTS", false)) {
            vm.skip(true, "FHEVM_SKIP_RPC_TESTS: the stand-in is reached through its RPC URL");
            return false;
        }
        dApp = IDummyNextDApp(_addrF(".dApp.address"));
        seedF = _addr(".dApp.seedF.address");
        seedN = _addr(".dApp.seedN.address");
        _registerEntry();
        _requireDeclaredTopology();
        fhevm.setAnvilMirror(false);
        bool mirror = fhevm.anvilMirror();
        assertFalse(mirror, "R-N-NODE-READONLY: the anvil mirror is still on");
        return true;
    }

    /// @dev R-N-ENTRY: `setFhevmChain(public.entry.chainAlias, data)`, every field given, `kmsGeneration` explicit,
    /// then `getFhevmChain(public.entry.fhevmGroup, public.entry.chainAlias)`. Every value is checked knownToF
    /// (R-N-NO-LEAK) before it reaches forge-fhevm-std.
    function _registerEntry() internal {
        StdFhevmChains.FhevmChainData memory data;
        data.fhevmGroup = _strF(".entry.fhevmGroup");
        data.chainId = _uintF(".entry.chainId");
        data.rpcUrl = _strF(".entry.rpcUrl");
        data.relayerUrl = _strF(".entry.relayerUrl");
        data.acl = _addrF(".entry.acl");
        data.fhevmExecutor = _addrF(".entry.fhevmExecutor");
        data.inputVerifier = _addrF(".entry.inputVerifier");
        data.kmsVerifier = _addrF(".entry.kmsVerifier");
        data.protocolConfig = _addrF(".entry.protocolConfig");
        data.kmsGeneration = _addrF(".entry.kmsGeneration");
        data.decryption = _addrF(".entry.decryption");
        data.inputVerification = _addrF(".entry.inputVerification");
        string memory entryAlias = _strF(".entry.chainAlias");
        setFhevmChain(entryAlias, data);
        entry = getFhevmChain(data.fhevmGroup, entryAlias);
    }

    /// @dev THE STAND-IN IS WHAT IT DECLARES (owner, 2026-12-08; dummy-next spec Q-N-GROUP, option (c)). The manifest's
    /// `topology.canonical` must agree with the canonical-chain table in force (the test copy that the `labnet`
    /// profile compiles: the production table does not know `labnet`) and with the entry's `kmsGeneration`. NOT
    /// written blind.
    function _requireDeclaredTopology() internal {
        canonical = vm.parseJsonBool(manifest, ".topology.canonical.value");
        uint256 canonicalChainId = LibFhevmCanonicalChains.canonicalChainIdOf(entry.fhevmGroup);
        assertNotEq(
            canonicalChainId,
            0,
            string.concat(
                "the table in force does not know group ", entry.fhevmGroup, ": run under FOUNDRY_PROFILE=labnet"
            )
        );
        assertEq(
            entry.chainId == canonicalChainId,
            canonical,
            "the manifest's topology.canonical disagrees with the canonical-chain table"
        );
        assertEq(
            entry.kmsGeneration != address(0), canonical, "the manifest's topology.canonical disagrees with the entry"
        );
    }

    function _entry() internal view returns (StdFhevmChains.FhevmChain memory) {
        return entry;
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Manifest reading (X-N-PUBLIC: every value is {value, knownToF})
    // ---------------------------------------------------------------------------------------------------------------

    function _valueKey(string memory path) internal pure returns (string memory) {
        return string.concat(path, ".value");
    }

    function _str(string memory path) internal view returns (string memory) {
        return vm.parseJsonString(manifest, _valueKey(path));
    }

    function _uint(string memory path) internal view returns (uint256) {
        return vm.parseJsonUint(manifest, _valueKey(path));
    }

    function _addr(string memory path) internal view returns (address) {
        return vm.parseJsonAddress(manifest, _valueKey(path));
    }

    function _bytes32(string memory path) internal view returns (bytes32) {
        return vm.parseJsonBytes32(manifest, _valueKey(path));
    }

    /// @dev R-N-NO-LEAK: a value handed to forge-fhevm-std must be marked knownToF true.
    function _requireKnownToF(string memory path) internal view {
        bool known = vm.parseJsonBool(manifest, string.concat(path, ".knownToF"));
        assertTrue(known, string.concat("R-N-NO-LEAK: ", path, " is knownToF false"));
    }

    function _strF(string memory path) internal view returns (string memory) {
        _requireKnownToF(path);
        return _str(path);
    }

    function _uintF(string memory path) internal view returns (uint256) {
        _requireKnownToF(path);
        return _uint(path);
    }

    function _addrF(string memory path) internal view returns (address) {
        _requireKnownToF(path);
        return _addr(path);
    }

    /// @dev A block of public.blocks. A block may be knownToF false: R-N-NO-LEAK allows it as a fork block only.
    function _blk(string memory name) internal view returns (uint256) {
        return vm.parseJsonUint(manifest, string.concat(".blocks.", name, ".value"));
    }

    function _contains(string[] memory list, string memory s) internal pure returns (bool) {
        bytes32 h = keccak256(bytes(s));
        for (uint256 i; i < list.length; ++i) {
            if (keccak256(bytes(list[i])) == h) return true;
        }
        return false;
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Blocks and forks (R-N-NODE-READONLY, R-N-PREFLIGHT)
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev R-N-NODE-READONLY: fork only at a block named in public.blocks (never `lastBlock` as such) or at or below
    /// D0.
    function _requireAllowedBlock(uint256 b) internal view {
        if (b <= _blk("D0")) return;
        if (b == _blk("D") || b == _blk("S_F") || b == _blk("U_minus_1") || b == _blk("U")) return;
        if (b == _blk("S_N") || b == _blk("B_F") || b == _blk("B_N")) return;
        assertTrue(false, "R-N-NODE-READONLY: fork block not named in public.blocks");
    }

    /// @dev R-N-PREFLIGHT on the raw fork at `b` (T-RAW-FORK). Leaves that raw fork active and records its id in
    /// `rawForkAt[b]`: it is also `unprep(phi)` of X-N-MAPPING. Returns the host contracts of the stand-in read there
    /// (empty below D).
    function _preflight(uint256 b) internal returns (string[] memory names, address[] memory hosts) {
        _requireAllowedBlock(b);
        string memory url = entry.rpcUrl;
        uint256 forkId;
        try vm.createSelectFork(url, b) returns (uint256 id) {
            forkId = id;
        } catch {
            assertTrue(false, "R-N-PREFLIGHT: raw fork of entry.rpcUrl failed (E-N-NODE-LOST?)");
        }
        rawForkAt[b] = forkId;
        assertEq(block.chainid, _uint(".chainId"), "R-N-PREFLIGHT: block.chainid differs from public.chainId");
        if (b < _blk("D")) return (names, hosts);
        assertGt(entry.acl.code.length, 0, "R-N-PREFLIGHT: entry.acl holds no code");
        string memory column = b >= _blk("U") ? "B_N" : "B_F";
        (names, hosts) = _hostNamesAndAddresses();
        for (uint256 i; i < hosts.length; ++i) {
            (bool ok, string memory version) = _readVersion(hosts[i]);
            assertTrue(ok, string.concat("R-N-PREFLIGHT: getVersion() failed on ", names[i]));
            string memory expected = _str(string.concat(".versions.", names[i], ".", column));
            assertEq(version, expected, string.concat("R-N-PREFLIGHT: getVersion() of ", names[i]));
        }
    }

    /// @dev R-N-ENTRY then table FF: the forge-fhevm-std fork `phi` at `b`, wrapping already on (see `_begin`).
    function _enterWrapped(uint256 b) internal returns (uint256 forkId) {
        _requireAllowedBlock(b);
        StdFhevmChains.FhevmChain memory e = _entry();
        forkId = fhevm.createSelectFork(e, b);
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Host contracts (F-HOST-SET-014, X-N-HOST-SET) through the calls of WRAPPER-API.md
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev Order: ACL, FHEVMExecutor, HCULimit, InputVerifier, KMSVerifier, ProtocolConfig, PauserSet, then
    /// KMSGeneration when the entry has one. HCULimit and PauserSet are read on the active fork, as F-HOST-SET-014
    /// says (on the raw fork when called from `_preflight`).
    function _hostNamesAndAddresses() internal view returns (string[] memory names, address[] memory hosts) {
        bool withKmsGeneration = entry.kmsGeneration != address(0);
        uint256 n = withKmsGeneration ? 8 : 7;
        names = new string[](n);
        hosts = new address[](n);
        names[0] = "ACL";
        hosts[0] = entry.acl;
        names[1] = "FHEVMExecutor";
        hosts[1] = entry.fhevmExecutor;
        names[2] = "HCULimit";
        hosts[2] = _readAddress(entry.fhevmExecutor, "getHCULimitAddress()");
        names[3] = "InputVerifier";
        hosts[3] = entry.inputVerifier;
        names[4] = "KMSVerifier";
        hosts[4] = entry.kmsVerifier;
        names[5] = "ProtocolConfig";
        hosts[5] = entry.protocolConfig;
        names[6] = "PauserSet";
        hosts[6] = _readAddress(entry.acl, "getPauserSetAddress()");
        if (withKmsGeneration) {
            names[7] = "KMSGeneration";
            hosts[7] = entry.kmsGeneration;
        }
    }

    function _readAddress(address target, string memory signature) internal view returns (address) {
        (bool ok, bytes memory ret) = target.staticcall(abi.encodeWithSignature(signature));
        assertTrue(ok && ret.length >= 32, string.concat("host call failed: ", signature));
        return abi.decode(ret, (address));
    }

    function _readVersion(address target) internal view returns (bool, string memory) {
        (bool ok, bytes memory ret) = target.staticcall(abi.encodeWithSignature("getVersion()"));
        if (!ok || ret.length < 64) return (false, "");
        return (true, abi.decode(ret, (string)));
    }

    /// @dev The low 20 bytes of the implementation slot (T-IMPL-SLOT, gap 5 "which proxies").
    function _slotImpl(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, IMPL_SLOT))));
    }

    /// @dev `IS_WRAPPER()` at a proxy (WRAPPER-API.md); false when the call fails.
    function _isWrapper(address proxy) internal view returns (bool) {
        (bool ok, bytes memory ret) = proxy.staticcall(abi.encodeWithSignature("IS_WRAPPER()"));
        if (!ok || ret.length < 32) return false;
        return abi.decode(ret, (bool));
    }

    /// @dev `IMPLEMENTATION()` at a wrapped proxy (WRAPPER-API.md); address(0) when the call fails.
    function _wrapperImplementation(address proxy) internal view returns (address) {
        (bool ok, bytes memory ret) = proxy.staticcall(abi.encodeWithSignature("IMPLEMENTATION()"));
        if (!ok || ret.length < 32) return address(0);
        return abi.decode(ret, (address));
    }

    function _readHosts(address[] memory hosts) internal view returns (HostReading memory r) {
        uint256 n = hosts.length;
        r.codeHashes = new bytes32[](n);
        r.impls = new address[](n);
        r.implCodeHashes = new bytes32[](n);
        r.versions = new string[](n);
        for (uint256 i; i < n; ++i) {
            r.codeHashes[i] = hosts[i].codehash;
            r.impls[i] = _slotImpl(hosts[i]);
            r.implCodeHashes[i] = r.impls[i].codehash;
            (, r.versions[i]) = _readVersion(hosts[i]);
        }
        r.aclOwner = _readAddress(entry.acl, "owner()");
        r.pauserSet = _readAddress(entry.acl, "getPauserSetAddress()");
        r.hcuLimit = _readAddress(entry.fhevmExecutor, "getHCULimitAddress()");
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Events (R-FF-OUTCOMES item 1)
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev (emitter, topic0) of each log emitted by a host contract or by the dApp, in order. Logs of any other
    /// address (a recording contract at a fresh address, gap 5 "outcomes kept") are left out; log data is not
    /// compared, since it holds handles ("handles excepted").
    function _hostAndDAppEvents(Vm.Log[] memory logs, address[] memory hosts)
        internal
        view
        returns (bytes32[] memory out)
    {
        bytes32[] memory tmp = new bytes32[](logs.length);
        uint256 n;
        for (uint256 i; i < logs.length; ++i) {
            if (!_isHostOrDApp(logs[i].emitter, hosts)) continue;
            bytes32 topic0 = logs[i].topics.length > 0 ? logs[i].topics[0] : bytes32(0);
            tmp[n] = keccak256(abi.encode(logs[i].emitter, topic0));
            ++n;
        }
        out = new bytes32[](n);
        for (uint256 j; j < n; ++j) {
            out[j] = tmp[j];
        }
    }

    function _isHostOrDApp(address emitter, address[] memory hosts) internal view returns (bool) {
        if (emitter == address(dApp)) return true;
        for (uint256 i; i < hosts.length; ++i) {
            if (emitter == hosts[i]) return true;
        }
        return false;
    }

    function _emitted(Vm.Log[] memory logs, address emitter, bytes32 topic0) internal pure returns (bool) {
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == emitter && logs[i].topics.length > 0 && logs[i].topics[0] == topic0) return true;
        }
        return false;
    }

    /// @dev Calls `setClearEuint32(VALUE_A, false)` as `caller` on the active fork and returns its success and the
    /// (emitter, topic0) list of `_hostAndDAppEvents`.
    function _setClearAndRecord(address caller, address[] memory hosts)
        internal
        returns (bool ok, bytes32[] memory events)
    {
        bytes memory data = abi.encodeCall(IDummyNextDApp.setClearEuint32, (VALUE_A, false));
        vm.recordLogs();
        vm.prank(caller);
        (ok,) = address(dApp).call(data);
        events = _hostAndDAppEvents(vm.getRecordedLogs(), hosts);
    }

    // ---------------------------------------------------------------------------------------------------------------
    // External wrappers, so that a revert inside an internal helper is observed with try/catch
    // ---------------------------------------------------------------------------------------------------------------

    function externalDecryptPublic(bytes32 handle) external returns (uint32) {
        return decryptPublic(euint32.wrap(handle));
    }

    function externalUserDecrypt(bytes32 handle, uint256 userPrivateKey) external returns (uint32) {
        return decrypt(euint32.wrap(handle), address(dApp), userPrivateKey);
    }

    function externalGetHcu(bytes32 handle) external returns (uint256) {
        return getHCU(euint32.wrap(handle));
    }

    function externalHasPlaintext(bytes32 handle) external returns (bool) {
        return hasPlaintext(euint32.wrap(handle));
    }

    function externalTryPlaintextOf(bytes32 handle) external returns (bool exists, uint32 clear) {
        return tryPlaintextOf(euint32.wrap(handle));
    }

    /// @dev The input recipe of gap 13: encrypt `x` for the dApp as `caller`, then `addEuint32` as `caller`.
    function externalAddEuint32As(address caller, uint32 x) external {
        (externalEuint32 input, bytes memory proof) = encryptUint32(x, address(dApp), caller);
        vm.prank(caller);
        dApp.addEuint32(input, proof, x, false);
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Checks shared by the F range (D-N-AT-F) and the N range (D-N-PARTIAL, D-N-PREPARED, D-N-HOST-SET, D-N-RULES)
    // ---------------------------------------------------------------------------------------------------------------

    /// @dev Row `wrap` (R-FF-READ, R-FF-WRAP): `fhevm.createSelectFork(entry, b)` is not refused; the stack is the
    /// entry's; the executor is wrapped; the SDK path is the production one (gap 5, R-WRAP-PRODUCTION-PATH).
    function _checkPreparedAsWrap(uint256 b) internal {
        _preflight(b);
        uint256 forkId = _enterWrapped(b);
        bool forked = fhevm.isForked();
        uint256 active = fhevm.activeFork();
        bool withProtocol = fhevm.hasProtocol();
        FhevmProtocolConfig memory p = fhevm.protocol();
        bool cleartextVerifier = _fhevmPrivate.useCleartextVerifier();
        assertTrue(forked, "row wrap: not on a fork after createSelectFork");
        assertEq(active, forkId, "row wrap: active fork is not the returned one");
        assertTrue(withProtocol, "row wrap: no current stack after createSelectFork");
        assertEq(p.acl, entry.acl, "row wrap: protocol().acl is not entry.acl");
        assertEq(p.executor, entry.fhevmExecutor, "row wrap: protocol().executor is not entry.fhevmExecutor");
        assertEq(p.kmsVerifier, entry.kmsVerifier, "row wrap: protocol().kmsVerifier is not entry.kmsVerifier");
        if (wrapMode) {
            assertTrue(_isWrapper(entry.fhevmExecutor), "R-FF-WRAP: the executor is not wrapped");
            assertFalse(cleartextVerifier, "R-WRAP-PRODUCTION-PATH: cleartext verifier in use");
        } else {
            assertFalse(_isWrapper(entry.fhevmExecutor), "swap mode: the executor is wrapped");
            assertTrue(cleartextVerifier, "swap mode: the swapped KMS verifier is not a cleartext one");
        }
    }

    /// @dev Gap 5 "which proxies" (R-WRAP-WHICH) and "fresh contracts" (R-WRAP-NEW-CONTRACTS, for the wrapper only).
    function _checkWrapsExecutorAndHcuLimit(uint256 b) internal {
        (, address[] memory hosts) = _preflight(b);
        HostReading memory raw = _readHosts(hosts);
        uint256 rawId = rawForkAt[b];
        _enterWrapped(b);
        address[2] memory wrappers;
        uint256[2] memory index = [EXECUTOR_INDEX, HCU_LIMIT_INDEX];
        for (uint256 k; k < 2; ++k) {
            address proxy = hosts[index[k]];
            assertTrue(_isWrapper(proxy), "R-WRAP-WHICH: IS_WRAPPER() is not true");
            wrappers[k] = _slotImpl(proxy);
            assertTrue(wrappers[k] != raw.impls[index[k]], "R-WRAP-WHICH: slot holds the deployed implementation");
            assertGt(wrappers[k].code.length, 0, "R-WRAP-WHICH: the slot address holds no code on the wrapped fork");
            assertFalse(vm.isPersistent(wrappers[k]), "R-WRAP-NEW-CONTRACTS: the wrapper is a persistent account");
        }
        vm.selectFork(rawId);
        for (uint256 k; k < 2; ++k) {
            assertEq(wrappers[k].code.length, 0, "R-WRAP-WHICH: the wrapper address holds code on the raw fork");
        }
    }

    /// @dev R-FF-WRAP (code of no host contract replaced) and gap 5 "delegation".
    function _checkNoHostCodeReplaced(uint256 b) internal {
        _checkNoHostCodeReplaced(b, false);
    }

    /// @dev As above, except that the `InputVerifier` proxy, when `inputVerifierSwapped`, must point at another
    /// implementation than the chain's: the hack of a FUTURE stack swaps it (owner,
    /// 2026-12-08). NOT written blind.
    function _checkNoHostCodeReplaced(uint256 b, bool inputVerifierSwapped) internal {
        (, address[] memory hosts) = _preflight(b);
        HostReading memory raw = _readHosts(hosts);
        _enterWrapped(b);
        for (uint256 i; i < hosts.length; ++i) {
            assertEq(hosts[i].codehash, raw.codeHashes[i], "R-FF-WRAP: code hash of a host contract changed");
            assertEq(raw.impls[i].codehash, raw.implCodeHashes[i], "R-WRAP-DELEGATION: implementation code changed");
            if (i == EXECUTOR_INDEX || i == HCU_LIMIT_INDEX) {
                address impl = _wrapperImplementation(hosts[i]);
                assertEq(impl, raw.impls[i], "R-WRAP-DELEGATION: IMPLEMENTATION() is not the deployed implementation");
            } else if (i == INPUT_VERIFIER_INDEX && inputVerifierSwapped) {
                assertNotEq(_slotImpl(hosts[i]), raw.impls[i], "the hack did not swap the InputVerifier");
            } else {
                assertEq(_slotImpl(hosts[i]), raw.impls[i], "R-FF-WRAP: implementation slot of an unwrapped proxy");
            }
        }
    }

    /// @dev Gap 5 "footprint" (and "static call" for `getVersion()` of the executor and of the HCULimit).
    function _checkFootprint(uint256 b) internal {
        (string[] memory names, address[] memory hosts) = _preflight(b);
        HostReading memory raw = _readHosts(hosts);
        _enterWrapped(b);
        HostReading memory wrapped = _readHosts(hosts);
        assertEq(wrapped.aclOwner, raw.aclOwner, "footprint: owner() of the ACL changed");
        assertEq(wrapped.pauserSet, raw.pauserSet, "footprint: getPauserSetAddress() of the ACL changed");
        assertEq(wrapped.hcuLimit, raw.hcuLimit, "footprint: getHCULimitAddress() of the executor changed");
        for (uint256 i; i < hosts.length; ++i) {
            assertEq(wrapped.versions[i], raw.versions[i], string.concat("footprint: getVersion() of ", names[i]));
        }
    }

    /// @dev Gap 5 "self-test" (readings right after preparation), "HCU readings" (right after the call) and
    /// "recording" (a result from a cleartext operand); R-FF-OUTCOMES item 3.
    function _checkRecordingAndHcu(uint256 b) internal {
        _preflight(b);
        _enterWrapped(b);
        FhevmHCUMeter memory atStart = lastHCU();
        assertEq(atStart.transaction, 0, "self-test: lastHCU().transaction after preparation");
        assertEq(atStart.maxHandle, 0, "self-test: lastHCU().maxHandle after preparation");
        address caller = makeAddr("recordingCaller");
        vm.prank(caller);
        euint32 r = dApp.setClearEuint32(VALUE_A, false);
        FhevmHCUMeter memory rightAfter = lastHCU();
        assertGt(rightAfter.transaction, 0, "HCU: lastHCU().transaction right after the call");
        assertTrue(hasPlaintext(r), "recording: no cleartext for a result made on the fork");
        assertEq(plaintextOf(r), VALUE_A, "recording: cleartext of a trivial encryption");
        assertGt(getHCU(r), 0, "HCU: getHCU of a result made on the fork");
    }

    /// @dev Input recipe of gap 13 (R-FF-OUTCOMES items 2 and 3, R-FF-SIGNERS: a proof forge-fhevm-std built).
    function _checkInputRecipe(uint256 b) internal {
        _preflight(b);
        _enterWrapped(b);
        address caller = makeAddr("inputCaller");
        vm.prank(caller);
        dApp.setClearEuint32(VALUE_A, false);
        (externalEuint32 input, bytes memory proof) = encryptUint32(SCALAR_X, address(dApp), caller);
        vm.prank(caller);
        dApp.addEuint32(input, proof, SCALAR_X, false);
        euint32 sum = dApp.getEuint32Of(caller);
        assertEq(plaintextOf(sum), VALUE_A + SCALAR_X, "input recipe: plaintextOf(getEuint32Of(c)) != u + x");
    }

    /// @dev Gap 5 "SDK path": decryption returns the recorded cleartext; a decryption the ACL does not allow reverts
    /// with non-empty revert data; `useCleartextVerifier()` is false (private hook).
    function _checkDecryptionPath(uint256 b) internal {
        _preflight(b);
        _enterWrapped(b);
        bool cleartextVerifier = _fhevmPrivate.useCleartextVerifier();
        assertEq(cleartextVerifier, !wrapMode, "SDK path: cleartext verifier use does not match the mode");
        (address caller, uint256 callerKey) = makeAddrAndKey("decryptCaller");
        vm.prank(caller);
        euint32 h = dApp.setClearEuint32(VALUE_B, true);
        assertEq(decryptPublic(h), VALUE_B, "SDK path: decryptPublic does not return the recorded cleartext");
        assertEq(decrypt(h, address(dApp), callerKey), VALUE_B, "SDK path: decrypt does not return the cleartext");
        (, uint256 otherKey) = makeAddrAndKey("notAllowedReader");
        try this.externalUserDecrypt(euint32.unwrap(h), otherKey) returns (uint32) {
            assertTrue(false, "SDK path: a decryption the ACL does not allow succeeded");
        } catch (bytes memory err) {
            assertGt(err.length, 0, "SDK path: refusal with empty revert data");
        }
    }

    /// @dev R-FF-UNKNOWN (with R-FF-REFUSE-BY-NAME as observed through WRAPPER-API.md: non-empty revert data) on the
    /// stored euint32 of `account`, a handle made before the fork; gap 5 "HCU readings": `getHCU(h) == 0`.
    function _checkUnknownRefused(uint256 b, address account) internal {
        _preflight(b);
        _enterWrapped(b);
        euint32 h = dApp.getEuint32Of(account);
        assertFalse(hasPlaintext(h), "R-FF-UNKNOWN: a handle made before the fork has a cleartext");
        assertEq(getHCU(h), 0, "HCU: getHCU of a handle inherited from the chain");
        try this.externalDecryptPublic(euint32.unwrap(h)) returns (uint32) {
            assertTrue(false, "R-FF-UNKNOWN: decryptPublic of an unknown handle succeeded");
        } catch (bytes memory err) {
            assertGt(err.length, 0, "R-FF-REFUSE-BY-NAME: decryptPublic refused with empty revert data");
        }
        bytes memory data = abi.encodeCall(IDummyNextDApp.addScalarEuint32, (SCALAR_X, false));
        vm.prank(account);
        (bool ok, bytes memory revertData) = address(dApp).call(data);
        assertFalse(ok, "R-FF-UNKNOWN: an operation on an unknown handle succeeded");
        assertGt(revertData.length, 0, "R-FF-REFUSE-BY-NAME: operation refused with empty revert data");
    }

    /// @dev Gap 5 "life of the fork": after a `vm.selectFork` round trip to the raw fork, and after an
    /// `fhevm.selectFork` round trip, the wrapped slot, the recorded cleartext and the HCU reading are kept.
    function _checkLifeOfFork(uint256 b) internal {
        _preflight(b);
        uint256 rawId = rawForkAt[b];
        uint256 wrappedId = _enterWrapped(b);
        address wrapper = _slotImpl(entry.fhevmExecutor);
        address caller = makeAddr("lifeCaller");
        vm.prank(caller);
        euint32 h = dApp.setClearEuint32(VALUE_A, false);
        uint256 hcu = getHCU(h);
        vm.selectFork(rawId);
        vm.selectFork(wrappedId);
        _assertKept(h, hcu, wrapper, "life of the fork, vm.selectFork round trip: ");
        _enterWrapped(b);
        fhevm.selectFork(wrappedId);
        _assertKept(h, hcu, wrapper, "life of the fork, fhevm.selectFork round trip: ");
    }

    function _assertKept(euint32 h, uint256 hcu, address wrapper, string memory where) internal {
        assertEq(_isWrapper(entry.fhevmExecutor), wrapMode, string.concat(where, "executor wrapping changed"));
        assertEq(_slotImpl(entry.fhevmExecutor), wrapper, string.concat(where, "wrapped slot changed"));
        assertTrue(hasPlaintext(h), string.concat(where, "recorded cleartext lost"));
        assertEq(plaintextOf(h), VALUE_A, string.concat(where, "recorded cleartext changed"));
        assertEq(getHCU(h), hcu, string.concat(where, "HCU reading changed"));
    }

    /// @dev Gap 5 "snapshots", with every type on the refusing policy.
    function _checkSnapshots(uint256 b) internal {
        _preflight(b);
        _enterWrapped(b);
        forkUnknownRefuse();
        address caller = makeAddr("snapshotCaller");
        vm.prank(caller);
        euint32 recordedBefore = dApp.setClearEuint32(VALUE_A, false);
        uint256 snapshotId = fhevm.snapshotState();
        vm.prank(caller);
        euint32 computedLater = dApp.setClearEuint32(VALUE_B, false);
        assertTrue(hasPlaintext(computedLater), "snapshots: result after the snapshot not recorded before revert");
        bool reverted = fhevm.revertToState(snapshotId);
        assertTrue(reverted, "snapshots: revertToState failed");
        assertFalse(hasPlaintext(computedLater), "snapshots: result after the snapshot still recorded");
        assertEq(getHCU(computedLater), 0, "snapshots: HCU of a result after the snapshot still recorded");
        assertTrue(hasPlaintext(recordedBefore), "snapshots: cleartext recorded before the snapshot lost");
        assertEq(plaintextOf(recordedBefore), VALUE_A, "snapshots: cleartext recorded before the snapshot changed");
    }

    /// @dev R-FF-OUTCOMES item 1 through X-N-MAPPING: the same call, by the same fresh account, on the raw fork
    /// first, then on the wrapped fork: same success, same (emitter, topic0) list for the host contracts and the dApp,
    /// and the handle's cleartext is the meaning of the call.
    function _checkOutcomeAndEventsMatchRaw(uint256 b) internal {
        (, address[] memory hosts) = _preflight(b);
        address caller = makeAddr("outcomeCaller");
        (bool okRaw, bytes32[] memory eventsRaw) = _setClearAndRecord(caller, hosts);
        _enterWrapped(b);
        (bool okWrapped, bytes32[] memory eventsWrapped) = _setClearAndRecord(caller, hosts);
        assertEq(okWrapped, okRaw, "R-FF-OUTCOMES item 1: success or revert differs from the raw fork");
        assertEq(eventsWrapped, eventsRaw, "R-FF-OUTCOMES item 1: host and dApp events differ from the raw fork");
        assertEq(plaintextOf(dApp.getEuint32Of(caller)), VALUE_A, "R-FF-OUTCOMES item 1: cleartext of the handle");
    }

    /// @dev Observation (gap 5, OPEN parts): `lastHCU()` read in a later call, and `resetHCU()`. Logs only.
    function _observeHcuOpenParts(uint256 b) internal {
        _preflight(b);
        _enterWrapped(b);
        address caller = makeAddr("hcuObserver");
        vm.prank(caller);
        euint32 r = dApp.setClearEuint32(VALUE_A, false);
        uint256 hcuBefore = getHCU(r);
        vm.prank(caller);
        dApp.setClearEuint32(VALUE_B, false);
        FhevmHCUMeter memory later = lastHCU();
        emit log_named_uint("OPEN lastHCU().transaction, later call", later.transaction);
        emit log_named_uint("OPEN lastHCU().maxHandle, later call", later.maxHandle);
        resetHCU();
        FhevmHCUMeter memory afterReset = lastHCU();
        emit log_named_uint("OPEN lastHCU().transaction after resetHCU()", afterReset.transaction);
        emit log_named_uint("OPEN lastHCU().maxHandle after resetHCU()", afterReset.maxHandle);
        emit log_named_uint("OPEN getHCU(r) before resetHCU()", hcuBefore);
        emit log_named_uint("OPEN getHCU(r) after resetHCU()", getHCU(r));
    }
}
