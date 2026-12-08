// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {VmSafe} from "forge-std/Vm.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FHEVM_DEVNET_GROUP} from "../../pkg/src/_private/FhevmPrivateGroups.sol";
import {LibFhevmFail} from "../../pkg/src/_private/LibFhevmFail.sol";
import {DevnetChains, DevnetChainsRegistry} from "../shared/DevnetChains.sol";

/// fix proposal FP-9: devnet is not meant for the public. Its addresses stay out of what the package publishes
/// (`pkg/src`, and the reference page of the chains), and no comment of the published sources names it (FR-45). The group
/// itself stays: a test registers its entries from `test/shared/DevnetChains.sol`, generated from the same config.
contract DevnetNotPublishedTest is TestFhevm, DevnetChainsRegistry {
    string internal constant SOURCES = "pkg/src";
    string internal constant CHAINS_PAGE = "docs/reference/chains-and-rpc.md";

    function test_thePublishedTableHasNoDevnetEntry() public {
        FhevmChain[] memory all = fhevmChains();
        for (uint256 i = 0; i < all.length; i++) {
            assertFalse(_eq(all[i].fhevmGroup, FHEVM_DEVNET_GROUP), string.concat("devnet entry: ", all[i].chainAlias));
        }
    }

    function test_sepoliaHasOnlyTheTestnetEntryAndHoodiNone() public {
        FhevmChain[] memory sepolia = getFhevmChains(11155111);
        assertEq(sepolia.length, 1, "one built-in entry on Sepolia");
        assertEq(sepolia[0].fhevmGroup, "testnet", "the testnet one");
        assertEq(getFhevmChains(560048).length, 0, "no built-in entry on Hoodi");
    }

    function test_noDevnetAddressInThePublishedSourcesOrTheChainsPage() public view {
        string[] memory files = _publishedFiles();
        for (uint256 f = 0; f < files.length; f++) {
            string memory text = vm.toLowercase(vm.readFile(files[f]));
            for (uint256 i = 0; i < DevnetChains.COUNT; i++) {
                (string memory chainAlias, FhevmChainData memory d) = DevnetChains.at(i);
                address[8] memory at = [
                    d.acl,
                    d.fhevmExecutor,
                    d.inputVerifier,
                    d.kmsVerifier,
                    d.protocolConfig,
                    d.kmsGeneration,
                    d.decryption,
                    d.inputVerification
                ];
                for (uint256 k = 0; k < at.length; k++) {
                    if (at[k] == address(0)) continue;
                    string memory needle = vm.toLowercase(vm.toString(at[k]));
                    assertFalse(
                        _contains(text, needle),
                        string.concat(files[f], " holds devnet/", chainAlias, " address ", vm.toString(at[k]))
                    );
                }
            }
        }
    }

    function test_noCommentOfThePublishedSourcesNamesDevnet() public view {
        VmSafe.DirEntry[] memory entries = vm.readDir(SOURCES, 8);
        for (uint256 e = 0; e < entries.length; e++) {
            if (entries[e].isDir || !_endsWith(entries[e].path, ".sol")) continue;
            string[] memory lines = vm.split(vm.readFile(entries[e].path), "\n");
            for (uint256 n = 0; n < lines.length; n++) {
                string memory line = vm.toLowercase(lines[n]);
                if (!_contains(line, "devnet") || _contains(line, "@custom:api")) continue;
                assertFalse(
                    _isComment(line),
                    string.concat(entries[e].path, ":", vm.toString(n + 1), " names devnet in a comment")
                );
            }
        }
    }

    /// FR-45: no public file (`pkg/src` outside the `_` folders, PUBLIC_API.md) names the group, not even as a
    /// constant: `FHEVM_DEVNET_GROUP` lives in `_private/`.
    function test_noPublicSourceNamesDevnet() public view {
        VmSafe.DirEntry[] memory entries = vm.readDir(SOURCES, 8);
        for (uint256 e = 0; e < entries.length; e++) {
            string memory path = entries[e].path;
            if (entries[e].isDir || !_endsWith(path, ".sol") || _inPrivateFolder(path)) continue;
            assertFalse(_contains(vm.toLowercase(vm.readFile(path)), "devnet"), string.concat(path, " names devnet"));
        }
    }

    /// FR-45: no doc page and no reference file names the group.
    function test_noDocPageOrReferenceFileNamesDevnet() public view {
        _assertNoDevnetUnder("docs", ".md");
        _assertNoDevnetUnder("reference", ".json");
    }

    function test_theEntryMixesDeploymentsMessageDoesNotNameDevnet() public pure {
        string memory m = LibFhevmFail.entryMixesDeployments(
            "testnet", "sepolia", "kmsGeneration", address(1), address(2), "acl", address(3)
        );
        assertFalse(_contains(vm.toLowercase(m), "devnet"), "a message shown to users names devnet");
    }

    /// The twin: devnet is still a group. Its entries, registered from the fixture, are found as before.
    function test_devnetIsStillAGroup_itsEntriesRegisterFromTheFixture() public {
        registerDevnetChains();
        (, FhevmChainData memory sepolia) = DevnetChains.at(0);
        assertEq(getFhevmChain(FHEVM_DEVNET_GROUP, "sepolia").acl, sepolia.acl, "devnet/sepolia");
        assertEq(getFhevmChains(11155111).length, 2, "testnet and devnet on Sepolia");
        assertEq(getFhevmChain("hoodi").fhevmGroup, FHEVM_DEVNET_GROUP, "hoodi defaults to devnet once registered");
    }

    // ------------------------------------------------------------------ helpers

    /// A file under a folder of `pkg/src` whose name starts with `_` (PUBLIC_API.md), read from the path below
    /// `pkg/src/`: the absolute path above it may hold such names too.
    function _inPrivateFolder(string memory path) private pure returns (bool) {
        string[] memory parts = vm.split(path, "pkg/src/");
        string memory rel = parts[parts.length - 1];
        return _startsWith(rel, "_") || _contains(rel, "/_");
    }

    function _assertNoDevnetUnder(string memory dir, string memory extension) private view {
        VmSafe.DirEntry[] memory entries = vm.readDir(dir, 8);
        for (uint256 e = 0; e < entries.length; e++) {
            string memory path = entries[e].path;
            if (entries[e].isDir || !_endsWith(path, extension)) continue;
            assertFalse(_contains(vm.toLowercase(vm.readFile(path)), "devnet"), string.concat(path, " names devnet"));
        }
    }

    function _publishedFiles() private view returns (string[] memory files) {
        VmSafe.DirEntry[] memory entries = vm.readDir(SOURCES, 8);
        files = new string[](entries.length + 1);
        uint256 n;
        for (uint256 e = 0; e < entries.length; e++) {
            if (!entries[e].isDir && _endsWith(entries[e].path, ".sol")) files[n++] = entries[e].path;
        }
        files[n++] = CHAINS_PAGE;
        assembly {
            mstore(files, n)
        }
    }

    /// A line whose `devnet` sits in a comment: a `//` comment before it, or a line of a `/* */` block.
    function _isComment(string memory line) private pure returns (bool) {
        string memory t = vm.trim(line);
        if (_startsWith(t, "*") || _startsWith(t, "/*")) return true;
        uint256 slash = vm.indexOf(line, "//");
        return slash != type(uint256).max && slash < vm.indexOf(line, "devnet");
    }

    function _eq(string memory a, string memory b) private pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }

    function _contains(string memory haystack, string memory needle) private pure returns (bool) {
        return vm.indexOf(haystack, needle) != type(uint256).max;
    }

    function _startsWith(string memory s, string memory prefix) private pure returns (bool) {
        return vm.indexOf(s, prefix) == 0;
    }

    function _endsWith(string memory s, string memory suffix) private pure returns (bool) {
        bytes memory b = bytes(s);
        bytes memory x = bytes(suffix);
        if (x.length > b.length) return false;
        for (uint256 i = 0; i < x.length; i++) {
            if (b[b.length - x.length + i] != x[i]) return false;
        }
        return true;
    }
}
