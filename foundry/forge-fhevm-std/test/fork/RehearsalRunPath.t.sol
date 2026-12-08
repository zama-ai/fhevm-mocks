// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {LibForkPath} from "../../pkg/src/_private/LibForkPath.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

interface IMaybeWrapper {
    // forge-lint: disable-next-line(mixed-case-function)
    function IS_WRAPPER() external view returns (bool);
}

/// THE REHEARSAL RUN OF `forge-test.sh` TAKES THE NEWER-STACK PATH. Every other test either pins its way
/// (`LibForkPath.pin`) or does not look at it, so both runs could swap and stay green while the newer-stack path went
/// untested. This test pins nothing: in the rehearsal run every fork is wrapped. In the engine's run nothing is
/// asserted: the engine wraps a supported stack never, and a newer one always, whichever Sepolia runs.
contract RehearsalRunPathTest is TestFhevm {
    function test_theRehearsalRunWrapsAnUnpinnedFork() public {
        vm.skip(!ForkBlocks.enabled("sepolia"));
        FhevmChain memory chain = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        fhevm.createSelectFork(chain, ForkBlocks.pinnedOrRecent(chain.rpcUrl, "SEPOLIA_FORK_BLOCK"));

        (bool ok, bytes memory answer) = chain.fhevmExecutor.staticcall(abi.encodeCall(IMaybeWrapper.IS_WRAPPER, ()));
        bool wrapped = ok && answer.length == 32 && abi.decode(answer, (bool));
        if (LibForkPath.rehearsalRun()) assertTrue(wrapped, "the rehearsal run did not take the newer-stack path");
    }
}
