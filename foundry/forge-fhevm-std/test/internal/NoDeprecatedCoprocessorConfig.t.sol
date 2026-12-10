// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VmSafe} from "forge-std/Vm.sol";

/// @notice The test suite reads a contract's FHEVM addresses with `getFhevmCoprocessorConfigOf`, as a
///         `FhevmProtocolConfig`. Only `DEPRECATED_FILE` may call the deprecated `getCoprocessorConfig` or import the
///         private `CoprocessorConfig` struct: it tests them until they go.
///
///         A named import of `CoprocessorConfig` comes from the FHEVM Solidity library only, the struct of the library
///         that a contract under test uses. Not caught: a plain `import "<file>";` of a file that declares or imports
///         the private struct, which no test of the suite writes.
///
///         The matching runs in cheatcodes, which cost no EVM gas: a scan byte by byte in Solidity grows with the
///         size of test/ and ends out of gas.
contract NoDeprecatedCoprocessorConfigTest is Test {
    string internal constant DEPRECATED_FILE = "test/examples/cheatsSafe/deprecate.CoprocessorConfig.t.sol";

    function test_onlyTheDeprecateFileUsesTheDeprecatedPath() public view {
        VmSafe.DirEntry[] memory entries = vm.readDir("test", 10);
        string memory found = "";
        uint256 scanned = 0;
        bool sawDeprecatedFile = false;
        for (uint256 i = 0; i < entries.length; i++) {
            string memory path = entries[i].path;
            if (entries[i].isDir || !_endsWith(path, ".sol")) continue;
            string memory source = vm.readFile(path);
            if (_endsWith(path, DEPRECATED_FILE)) {
                sawDeprecatedFile = true;
                assertTrue(_usesTheDeprecatedPath(source), "the deprecate file no longer uses what it is allowed to");
                continue;
            }
            scanned++;
            if (_usesTheDeprecatedPath(source)) found = string.concat(found, "\n  ", path);
        }
        assertGt(scanned, 100, "the guard scanned almost no file of test/");
        assertTrue(sawDeprecatedFile, string.concat(DEPRECATED_FILE, " was not found"));
        assertEq(found, "", string.concat("files that use the deprecated CoprocessorConfig path:", found));
    }

    /// A call of the cheat, or the private struct reached by an import.
    function _usesTheDeprecatedPath(string memory source) private pure returns (bool) {
        // Most files never name the struct: the copies below run only on the few that do.
        if (!vm.contains(source, string.concat("Coprocessor", "Config"))) return false;
        return _callsTheCheat(source) || _importsThePrivateStruct(source);
    }

    /// A call of the cheat: the name followed by `(`, once the calls on `ZamaConfig` and `Impl` (after a `.`) and the
    /// declarations in the copies of `ZamaConfig` (after `function `) are removed. Split, so that this file does not
    /// match its own patterns.
    function _callsTheCheat(string memory source) private pure returns (bool) {
        string memory call = string.concat("getCoprocessor", "Config(");
        string memory rest = vm.replace(source, string.concat(".", call), "");
        rest = vm.replace(rest, string.concat("function ", call), "");
        return vm.contains(rest, call);
    }

    // An import of the file that declares the private struct, or a named import of `CoprocessorConfig` from a path
    // that does not start with `@fhevm/solidity/`. White space is removed first, so that a multi-line import reads
    // as one.
    function _importsThePrivateStruct(string memory source) private pure returns (bool) {
        if (vm.contains(source, string.concat("LibFhevmCoprocessor", "Config.sol"))) return true;
        string memory compact = vm.replace(vm.replace(vm.replace(source, " ", ""), "\n", ""), "\t", "");
        string[] memory imports = vm.split(compact, "import{");
        for (uint256 i = 1; i < imports.length; i++) {
            string[] memory parts = vm.split(imports[i], "}from");
            if (parts.length < 2) continue;
            string memory names = string.concat(",", parts[0], ",");
            string memory struct_ = string.concat("Coprocessor", "Config");
            bool named = vm.contains(names, string.concat(",", struct_, ","))
                || vm.contains(names, string.concat(",", struct_, "as"));
            if (named && vm.indexOf(parts[1], "\"@fhevm/solidity/") != 0) return true;
        }
        return false;
    }

    function _endsWith(string memory text, string memory suffix) private pure returns (bool) {
        bytes memory t = bytes(text);
        bytes memory s = bytes(suffix);
        if (t.length < s.length) return false;
        for (uint256 j = 0; j < s.length; j++) {
            if (t[t.length - s.length + j] != s[j]) return false;
        }
        return true;
    }
}
