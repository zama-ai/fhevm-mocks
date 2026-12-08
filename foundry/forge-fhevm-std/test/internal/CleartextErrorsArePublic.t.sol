// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VmSafe} from "forge-std/Vm.sol";

/// @notice The test suite names an error of the cleartext stack through the public `ICleartextErrors` only, never
///         through a private file (`ICleartextKMSVerifier`, `LibKmsVerifier`, `LibFhevmHandle`): a test shows what a
///         user of the package can write. Two forms are refused: an error name qualified by any name but
///         `ICleartextErrors`, and an error name with no qualifier followed by `.selector`, which a contract that
///         inherits a private interface can write. A bare name in a comment is neither.
///
///         The matching runs in cheatcodes, which cost no EVM gas: a scan byte by byte in Solidity grows with the
///         size of test/ and ends out of gas.
contract CleartextErrorsArePublicTest is Test {
    function test_everyCleartextErrorIsNamedThroughICleartextErrors() public view {
        VmSafe.DirEntry[] memory entries = vm.readDir("test", 10);
        string memory found = "";
        uint256 scanned = 0;
        for (uint256 i = 0; i < entries.length; i++) {
            string memory path = entries[i].path;
            if (entries[i].isDir || !_endsWith(path, ".sol")) continue;
            scanned++;
            if (_namesAPrivateError(vm.readFile(path))) found = string.concat(found, "\n  ", path);
        }
        assertGt(scanned, 100, "the guard scanned almost no file of test/");
        assertEq(found, "", string.concat("files that name a CleartextError through a private file:", found));
    }

    /// Split, so that this file does not match its own patterns.
    function _namesAPrivateError(string memory source) private pure returns (bool) {
        string memory prefix = string.concat("Cleartext", "Error");
        // Remove the public forms; what is left names an error some other way.
        string memory rest = vm.replace(source, string.concat("I", prefix, "s.", prefix), "");
        if (vm.contains(rest, string.concat(".", prefix))) return true;
        string[] memory parts = vm.split(rest, prefix);
        for (uint256 i = 1; i < parts.length; i++) {
            if (_startsWithNameThenSelector(bytes(parts[i]))) return true;
        }
        return false;
    }

    /// `<rest of an identifier>.selector`: the part of the source that follows an unqualified `CleartextError`.
    function _startsWithNameThenSelector(bytes memory text) private pure returns (bool) {
        uint256 at = 0;
        while (at < text.length && _isIdentifierByte(text[at])) at++;
        bytes memory selector = bytes(".selector");
        if (text.length < at + selector.length) return false;
        for (uint256 j = 0; j < selector.length; j++) {
            if (text[at + j] != selector[j]) return false;
        }
        return true;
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

    function _isIdentifierByte(bytes1 b) private pure returns (bool) {
        return (b >= "a" && b <= "z") || (b >= "A" && b <= "Z") || (b >= "0" && b <= "9") || b == "_" || b == "$";
    }
}
