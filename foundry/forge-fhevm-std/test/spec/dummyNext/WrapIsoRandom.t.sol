// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {SpecDapp} from "../contracts/SpecDapp.sol";
import {Outcome, WrapIsoBase} from "./WrapIsoBase.sol";

/// @notice FP-8, "Random cleartexts": on a wrapped fork, each random draw gets its own cleartext. The cleartext
/// arithmetic (`CleartextForgeArithmetic`) draws from forge's random stream and ignores the seed, so the wrapper's
/// zero seed does not repeat values. 64-bit draws, so two draws collide by chance with probability 2^-64 (2^-32 for
/// the bounded pair). NOT written blind.
contract WrapIsoRandomTest is WrapIsoBase {
    bytes32 private constant RANDOM_SALT = keccak256("fp8.wrap-iso.random");
    uint64 private constant BOUND = uint64(1) << 32;

    /// @dev Two draws of one type, two cleartexts.
    function test_twoDrawsOfOneTypeGetTwoCleartextsOnAWrappedFork() public {
        SpecDapp d = _wrappedDapp();
        if (address(d) == address(0)) return;
        Outcome memory first = _recordAt(address(d), "rand64 #1", address(this), abi.encodeCall(SpecDapp.rand64, ()));
        Outcome memory second = _recordAt(address(d), "rand64 #2", address(this), abi.encodeCall(SpecDapp.rand64, ()));
        _requireDrawn(first);
        _requireDrawn(second);
        assertNotEq(first.result, second.result, "the two draws have one handle");
        assertNotEq(first.plaintext, second.plaintext, "the two draws have one cleartext");
    }

    /// @dev Two bounded draws of one bound, two cleartexts, each below the bound.
    function test_twoBoundedDrawsGetTwoCleartextsBelowTheBoundOnAWrappedFork() public {
        SpecDapp d = _wrappedDapp();
        if (address(d) == address(0)) return;
        bytes memory call = abi.encodeCall(SpecDapp.rand64Bounded, (BOUND));
        Outcome memory first = _recordAt(address(d), "rand64Bounded #1", address(this), call);
        Outcome memory second = _recordAt(address(d), "rand64Bounded #2", address(this), call);
        _requireDrawn(first);
        _requireDrawn(second);
        assertLt(first.plaintext, BOUND, "the first draw is not below the bound");
        assertLt(second.plaintext, BOUND, "the second draw is not below the bound");
        assertNotEq(first.plaintext, second.plaintext, "the two bounded draws have one cleartext");
    }

    function _wrappedDapp() private returns (SpecDapp d) {
        if (!_begin(_anyScenario())) return d;
        _enterWrapped(_blk("B_F"));
        assertTrue(_isWrapper(entry.fhevmExecutor), "the fork is not wrapped");
        d = new SpecDapp{salt: RANDOM_SALT}(entry.acl, entry.fhevmExecutor, entry.kmsVerifier);
    }

    function _requireDrawn(Outcome memory o) private pure {
        require(o.ok, string.concat(o.label, ": reverted"));
        require(o.hasPlaintext, string.concat(o.label, ": no cleartext recorded"));
    }
}
