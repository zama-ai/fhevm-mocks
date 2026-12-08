// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {LibHostUpgradeCode} from "../../pkg/src/_host/LibHostUpgradeCode.sol";

import {aclAdd, fhevmExecutorAdd, inputVerifierAdd} from "./nextgen/addresses/FHEVMHostAddresses.sol";
import {NextGenStack} from "./nextgen/NextGenStack.sol";
import {LibHackInputVerifierCases} from "./LibHackInputVerifierCases.sol";

/// THE COPROCESSOR HALF ON THE NEXT GENERATION: `ACL`, `FHEVMExecutor` and `InputVerifier` copied verbatim from
/// zama-ai/fhevm main (commit 82b5925e3), each behind a proxy at its compiled-in address, with three chain
/// coprocessors. The swapped code is the v14 `InputVerifier`, patched to the next-generation ACL. The cases are in
/// LibHackInputVerifierCases.sol.
contract LibHackInputVerifierNextGenTest is LibHackInputVerifierCases {
    function setUp() public override {
        super.setUp();
        NextGenStack.deployInputPath(
            makeAddr("nextgen-acl-owner"), makeAddr("gateway-input-verification"), uint64(block.chainid)
        );
    }

    function _inputVerifier() internal pure override returns (address) {
        return inputVerifierAdd;
    }

    function _executor() internal pure override returns (address) {
        return fhevmExecutorAdd;
    }

    function _acl() internal pure override returns (address) {
        return aclAdd;
    }

    function _roles() internal pure override returns (address[10] memory) {
        return NextGenStack.roles();
    }

    function _chainSignerKey(address signer) internal pure override returns (uint256) {
        for (uint256 i = 0; i < NextGenStack.CHAIN_COPROCESSOR_COUNT; i++) {
            if (vm.addr(NextGenStack.chainCoprocessorKey(i)) == signer) return NextGenStack.chainCoprocessorKey(i);
        }
        revert("not a chain coprocessor");
    }
}
