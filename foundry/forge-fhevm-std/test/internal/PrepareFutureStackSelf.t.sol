// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FhevmVm, FHEVM_VM_ADDRESS} from "../../pkg/src/_private/FhevmVm.sol";

/// NO USER CHOOSES THE WAY (owner, 2026-12-08). `FhevmVm.prepareFutureStackSelf` runs the newer-stack path; it is
/// external only so the engine can catch its errors. Called from anywhere but the engine, it would let a test force
/// that path on any stack: the engine refuses every other caller.
contract PrepareFutureStackSelfTest is TestFhevm {
    function test_noCallerButTheEngineRunsTheNewerStackPath() public {
        FhevmChain memory chain = getFhevmChain("testnet", "sepolia");
        vm.expectRevert(bytes("FhevmVm: internal entry"));
        FhevmVm(FHEVM_VM_ADDRESS).prepareFutureStackSelf(chain);
    }
}
