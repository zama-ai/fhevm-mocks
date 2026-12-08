// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHEVM_TESTNET_GROUP} from "../../pkg/src/StdFhevmChains.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
import {SpecBase} from "./SpecBase.sol";

/// Spec cases on a local anvil node: R_empty on a node with no stack (M-010) and R_clearfork on a node where an
/// earlier fork mirrored the cleartext stack (M-044, M-045). Test level `fork (local anvil node)`.
///
/// FIXTURE (none in conventions.md, catalog B-G22): the run starts the node and sets
///   FHEVM_SPEC_ANVIL_RPC_URL  the node's URL (unset or empty: every test skips);
///   FHEVM_SPEC_ANVIL_ALIAS    the alias given to `cleartextChain` (default "anvil").
/// Both names are this suite's own. M-010 expects a fresh node; once M-044 or M-045 has mirrored a stack on it, the
/// node is no longer fresh (the expected result, "not refused", is the same for R_clearfork).
contract SpecAnvilClearforkTest is SpecBase {
    function specXCleartextChain(string calldata chainAlias) external returns (FhevmChain memory) {
        return cleartextChain(chainAlias);
    }

    function _specAnvil() internal returns (bool live, FhevmChain memory c) {
        string memory url = vm.envOr("FHEVM_SPEC_ANVIL_RPC_URL", string(""));
        if (bytes(url).length == 0) {
            _specSkip("no local anvil node: set FHEVM_SPEC_ANVIL_RPC_URL (and FHEVM_SPEC_ANVIL_ALIAS)");
            return (false, c);
        }
        string memory chainAlias = vm.envOr("FHEVM_SPEC_ANVIL_ALIAS", string("anvil"));
        try this.specXCleartextChain(chainAlias) returns (FhevmChain memory entry) {
            c = entry;
        } catch {
            _specSkip(string.concat("cleartextChain(\"", chainAlias, "\") reverted: set FHEVM_SPEC_ANVIL_ALIAS"));
            return (false, c);
        }
        c.rpcUrl = url;
        live = true;
    }

    // M-010 — [T-MODE] 3 (mode 5 almost fires: nothing mirrored), B3 [D-B-EMPTY]
    function test_cleartextChainOnFreshAnvilNode_notRefusedAndHasProtocol() public {
        (bool live, FhevmChain memory c) = _specAnvil();
        if (!live) return;
        fhevm.createSelectFork(c);
        assertTrue(fhevm.hasProtocol(), "no current stack after forking a fresh anvil node");
    }

    /// The earlier fork of M-044 / M-045: deploys the cleartext stack into the fork and mirrors it onto the node.
    function _specMirrorOnNode(FhevmChain memory c) internal returns (FhevmProtocolConfig memory p) {
        assertTrue(fhevm.anvilMirror(), "anvilMirror() default is not true");
        fhevm.createSelectFork(c);
        p = fhevm.protocol();
    }

    // M-044 — B16 [D-B-CLEAR-SAME], [R-CLEARFORK-GEN], [T-MODE] 5, [W-MIRROR] (only "not refused" is asserted)
    function test_mirroredStackForkedWithNetworkGroupEntry_notRefused() public {
        (bool live, FhevmChain memory c) = _specAnvil();
        if (!live) return;
        FhevmProtocolConfig memory p = _specMirrorOnNode(c);
        FhevmChain memory e = _specCopy(c);
        e.fhevmGroup = FHEVM_TESTNET_GROUP;
        e.chainAlias = "specanvil";
        e.chainId = block.chainid;
        e.acl = p.acl;
        e.fhevmExecutor = p.executor;
        e.kmsVerifier = p.kmsVerifier;
        setFhevmChain("specanvil", e);
        fhevm.createSelectFork(getFhevmChain(FHEVM_TESTNET_GROUP, "specanvil"));
    }

    // M-045 — B16 [D-B-CLEAR-SAME], [T-MODE] 5 ("cleartextChain included"), [R-ENTRY-MATCH] INVARIANT (a cleartext
    // stack does not make a local entry a mismatch) (only "not refused" is asserted)
    function test_mirroredStackForkedWithCleartextChain_notRefused() public {
        (bool live, FhevmChain memory c) = _specAnvil();
        if (!live) return;
        _specMirrorOnNode(c);
        fhevm.createSelectFork(c);
    }
}
