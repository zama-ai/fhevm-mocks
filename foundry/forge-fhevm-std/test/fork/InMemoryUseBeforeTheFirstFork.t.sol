// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {CoprocessorConfig} from "@fhevm/solidity/lib/Impl.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";

import {TestFhevm} from "../../pkg/src/TestFhevm.sol";
import {FhevmProtocolConfig} from "../../pkg/src/IFhevm.sol";
import {ForkBlocks} from "../shared/ForkBlocks.sol";

/// A dApp of the stack that `fhevm.protocol()` names: in memory, the in-memory stack; on a fork, the fork's.
contract SumDapp {
    euint64 public sum;

    constructor(FhevmProtocolConfig memory p) {
        FHE.setCoprocessor(
            CoprocessorConfig({ACLAddress: p.acl, CoprocessorAddress: p.executor, KMSVerifierAddress: p.kmsVerifier})
        );
    }

    function computeSum() external {
        sum = FHE.add(FHE.asEuint64(3), FHE.asEuint64(4));
        FHE.allowThis(sum);
    }

    /// A permission: an ACL write.
    function allowSumTo(address account) external {
        FHE.allow(sum, account);
    }

    function makeSumPublic() external {
        FHE.makePubliclyDecryptable(sum);
    }

    /// An FHE operation on a handle that this dApp did not compute.
    function addOneTo(euint64 handle) external returns (euint64) {
        return FHE.add(handle, FHE.asEuint64(1));
    }
}

abstract contract ArbitrumForkBase is TestFhevm {
    string internal constant HALF_PRESENT_STACK = "ENTRY NAMES A CONTRACT THAT IS NOT THERE";

    FhevmChain internal arbitrum;
    uint256 internal blockNumber;
    bool internal forked;

    function extCreateSelectFork() external returns (uint256) {
        return fhevm.createSelectFork(arbitrum, blockNumber);
    }

    /// A second fork of Arbitrum is refused, by the title of the half-present stack.
    function _assertASecondForkIsRefused() internal {
        (bool ok, bytes memory reason) = address(this).call(abi.encodeCall(this.extCreateSelectFork, ()));
        assertFalse(ok, "the second fork is refused");
        assertTrue(vm.indexOf(string(reason), HALF_PRESENT_STACK) != type(uint256).max, string(reason));
    }

    /// A second fork of Arbitrum prepares, and computes.
    function _assertASecondForkPrepares() internal {
        fhevm.createSelectFork(arbitrum, blockNumber);
        SumDapp onSecondFork = new SumDapp(fhevm.protocol());
        onSecondFork.computeSum();
        assertEq(plaintextOf(onSecondFork.sum()), 7, "the second fork computes");
    }

    function _setUpArbitrum() internal {
        if (!ForkBlocks.enabled("arbitrum")) return;
        arbitrum = ForkBlocks.withPrivateRpc(cleartextChain("arbitrum"), "arbitrum");
        blockNumber = ForkBlocks.pinnedOrRecent(arbitrum.rpcUrl, "ARBITRUM_FORK_BLOCK");
        forked = true;
    }
}

/**
 * @notice A KNOWN LIMITATION, documented in docs/concepts/local-and-forked-stacks.md ("Use FHEVM after the first
 *         fork") and docs/troubleshooting.md. These tests pin today's behaviour; a later version may fix it
 *         (fix proposal FP-1), and these tests then change with the docs.
 *
 * @dev A fork of a chain without FHEVM runs the `local` stack at the same addresses as the in-memory stack.
 *      Foundry starts every fork that the test selects from the accounts that the test touched in memory before
 *      its first fork, read or written: the first fork keeps their storage slots, a later fork their code too.
 *      The first fork's stack then holds what the in-memory stack held in those slots; after a decryption the
 *      first fork fails on the KMS context; and a later fork holds a half-present stack that the library refuses.
 *      A test that uses FHEVM only after its first fork is clean. Each claim of the docs is one test here, or in
 *      test/anvilReusedNode/InMemoryUseBeforeTheForkOfAReusedNode.t.sol for an anvil node.
 */
contract InMemoryUseBeforeTheFirstForkTest is ArbitrumForkBase {
    function setUp() public override {
        super.setUp();
        _setUpArbitrum();
    }

    /// The trap: the test uses the in-memory stack, then forks.
    function test_notOk_aSumInMemoryBeforeTheFork_showsOnTheFork() public {
        vm.skip(!forked);
        // [!region notOk]
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum(); // the in-memory stack records the sum
        euint64 sum = inMemory.sum();

        fhevm.createSelectFork(arbitrum, blockNumber);

        assertTrue(hasPlaintext(sum)); // the stack of the fork holds the record of the in-memory stack
        // [!endregion notOk]
    }

    /// The way out: fork first, then use FHEVM.
    function test_ok_forkFirst_theForkStartsClean() public {
        vm.skip(!forked);
        // [!region ok]
        fhevm.createSelectFork(arbitrum, blockNumber); // fork before any use of FHEVM in the test

        SumDapp onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();

        assertEq(plaintextOf(onFork.sum()), 7);
        // [!endregion ok]
    }

    /// The fix for `NonIncreasingKmsContextId`: fork first, then decrypt on the fork.
    function test_forkFirst_thenADecryption_works() public {
        vm.skip(!forked);
        fhevm.createSelectFork(arbitrum, blockNumber);
        SumDapp onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();
        onFork.makeSumPublic();

        assertEq(decryptPublic(onFork.sum()), 7);
    }

    /// A later fork of a chain without FHEVM starts with the contracts that the test touched in memory, with their
    /// in-memory code, and without the others: the library refuses the half-present stack.
    function test_aSecondForkAfterAnInMemoryUse_failsToPrepare() public {
        vm.skip(!forked);
        new SumDapp(fhevm.protocol()).computeSum();
        fhevm.createSelectFork(arbitrum, blockNumber);

        _assertASecondForkIsRefused();
    }

    /// An encryption is a use too: the library reads the in-memory stack to build the input.
    function test_anEncryptionBeforeTheFirstFork_makesASecondForkFail() public {
        vm.skip(!forked);
        encryptUint64(5, address(this), address(this));
        fhevm.createSelectFork(arbitrum, blockNumber);

        _assertASecondForkIsRefused();
    }

    /// A `hasPlaintext` read is a use too, even of a handle that no stack computed.
    function test_aHasPlaintextBeforeTheFirstFork_makesASecondForkFail() public {
        vm.skip(!forked);
        hasPlaintext(euint64.wrap(bytes32(uint256(1))));
        fhevm.createSelectFork(arbitrum, blockNumber);

        _assertASecondForkIsRefused();
    }

    /// The fork first, then a use, then a second fork: nothing of the first fork is carried, the second prepares.
    function test_aUseOnTheFirstFork_thenASecondFork_prepares() public {
        vm.skip(!forked);
        fhevm.createSelectFork(arbitrum, blockNumber);
        new SumDapp(fhevm.protocol()).computeSum();

        _assertASecondForkPrepares();
    }

    /// A `rollFork` starts the fork again from the accounts used in memory: the record is still there after it.
    function test_aRollForkAfterAnInMemoryUse_keepsTheRecord() public {
        vm.skip(!forked);
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        euint64 sum = inMemory.sum();
        fhevm.createSelectFork(arbitrum, blockNumber);

        fhevm.rollFork(blockNumber + 5);

        assertTrue(hasPlaintext(sum), "the rolled fork holds the record of the in-memory stack");
    }

    /// The twin: with no use at all, a second fork prepares.
    function test_aSecondForkWithNoUse_prepares() public {
        vm.skip(!forked);
        fhevm.createSelectFork(arbitrum, blockNumber);

        _assertASecondForkPrepares();
    }

    /// The slots are taken when the fork is selected, not when the fork is created.
    function test_aForkCreatedBeforeTheUseAndSelectedAfterIt_holdsTheRecord() public {
        vm.skip(!forked);
        uint256 forkId = fhevm.createFork(arbitrum, blockNumber);
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        euint64 sum = inMemory.sum();

        fhevm.selectFork(forkId);

        assertTrue(hasPlaintext(sum), "the fork selected after the use holds the record");
    }
}

/// The cases whose in-memory work runs in `setUp`.
contract InMemoryUseInSetUpTest is ArbitrumForkBase {
    uint256 internal constant USER_KEY = 0xA11CE;
    bytes4 internal constant NON_INCREASING_KMS_CONTEXT_ID =
        bytes4(keccak256("NonIncreasingKmsContextId(uint256,uint256)"));

    SumDapp internal inMemory;

    function setUp() public override {
        super.setUp();
        _setUpArbitrum();
        inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        inMemory.makeSumPublic();
        inMemory.allowSumTo(vm.addr(USER_KEY));
    }

    /// Work in `setUp` that the test does not touch before the fork stays in memory.
    function test_setUpWorkNotTouchedBeforeTheFork_doesNotShowOnTheFork() public {
        vm.skip(!forked);
        euint64 sum = inMemory.sum(); // a call to the dApp, not to the stack

        fhevm.createSelectFork(arbitrum, blockNumber);

        assertFalse(hasPlaintext(sum), "the fork's stack holds no record");
    }

    /// Work in `setUp` that the test does not touch before its first fork lets a later fork prepare too.
    function test_setUpWorkNotTouchedBeforeTheFork_aSecondForkPrepares() public {
        vm.skip(!forked);
        fhevm.createSelectFork(arbitrum, blockNumber);

        _assertASecondForkPrepares();
    }

    /// A `decryptPublic` before the first fork reads the KMS context of the in-memory `KMSVerifier`: the first fork
    /// starts with that context, and the stack that the library deploys on the fork cannot open its own.
    function test_aDecryptPublicBeforeTheFirstFork_makesTheFirstForkFail() public {
        vm.skip(!forked);
        assertEq(decryptPublic(inMemory.sum()), 7); // reads the in-memory stack

        _assertTheFirstForkFailsOnTheKmsContext();
    }

    /// A user decryption before the first fork reads the same KMS context.
    function test_aUserDecryptBeforeTheFirstFork_makesTheFirstForkFail() public {
        vm.skip(!forked);
        assertEq(decrypt(inMemory.sum(), address(inMemory), USER_KEY), 7); // reads the in-memory stack

        _assertTheFirstForkFailsOnTheKmsContext();
    }

    function _assertTheFirstForkFailsOnTheKmsContext() private {
        (bool ok, bytes memory reason) = address(this).call(abi.encodeCall(this.extCreateSelectFork, ()));
        assertFalse(ok, "the first fork fails");
        // The first four bytes ARE the selector: a deliberate truncation, not a value that could be lost.
        // forge-lint: disable-next-line(unsafe-typecast)
        assertEq(bytes4(reason), NON_INCREASING_KMS_CONTEXT_ID, "NonIncreasingKmsContextId");
    }

    /// A read is a use: reading the record of `setUp` before the fork carries the record into the fork.
    function test_aReadInTheTestBeforeTheFork_showsOnTheFork() public {
        vm.skip(!forked);
        euint64 sum = inMemory.sum();
        assertEq(plaintextOf(sum), 7); // reads the in-memory stack

        fhevm.createSelectFork(arbitrum, blockNumber);

        assertTrue(hasPlaintext(sum), "the read slot holds the in-memory record on the fork");
    }
}

/// The best practice: the fork is selected in `setUp`, before any use of FHEVM; the test and later forks are clean.
contract ForkInSetUpTest is ArbitrumForkBase {
    SumDapp internal onFork;

    function setUp() public override {
        super.setUp();
        _setUpArbitrum();
        if (!forked) return;
        fhevm.createSelectFork(arbitrum, blockNumber);
        onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();
    }

    function test_forkInSetUp_theTestComputesOnAClean_fork() public {
        vm.skip(!forked);
        assertEq(plaintextOf(onFork.sum()), 7);
    }

    function test_forkInSetUp_aSecondForkPrepares() public {
        vm.skip(!forked);
        _assertASecondForkPrepares();
    }
}

/// The best practice "two test contracts", in-memory side: every use that breaks a fork in the same test, a sum, a
/// read, a public and a user decryption, works here, because this contract never forks.
contract TwoContractsInMemorySideTest is TestFhevm {
    uint256 internal constant USER_KEY = 0xA11CE;

    function test_twoContracts_theInMemoryContractComputesAndDecrypts() public {
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        inMemory.makeSumPublic();
        inMemory.allowSumTo(vm.addr(USER_KEY));
        euint64 sum = inMemory.sum();

        assertEq(plaintextOf(sum), 7, "plaintextOf");
        assertEq(decryptPublic(sum), 7, "decryptPublic");
        assertEq(decrypt(sum, address(inMemory), USER_KEY), 7, "decrypt");
    }
}

/// The best practice "two test contracts", fork side: the contract that forks uses no FHEVM before its first fork,
/// so its fork starts clean and a later fork prepares, while the other contract uses the in-memory stack.
contract TwoContractsForkSideTest is ArbitrumForkBase {
    function setUp() public override {
        super.setUp();
        _setUpArbitrum();
    }

    function test_twoContracts_theForkContractStartsCleanAndForksAgain() public {
        vm.skip(!forked);
        fhevm.createSelectFork(arbitrum, blockNumber);
        SumDapp onFork = new SumDapp(fhevm.protocol());
        onFork.computeSum();
        euint64 sum = onFork.sum();
        assertEq(plaintextOf(sum), 7, "the fork computes");
        onFork.makeSumPublic();
        assertEq(decryptPublic(sum), 7, "the fork decrypts");

        _assertASecondForkPrepares();
    }
}

/// Why a value computed in memory is no use on the fork: the fork's ACL rejects a handle of another chain.
contract InMemoryHandleOnTheForkTest is ArbitrumForkBase {
    SumDapp internal inMemory;

    function setUp() public override {
        super.setUp();
        _setUpArbitrum();
        inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
    }

    function test_aHandleComputedInMemory_isRejectedOnTheFork() public {
        vm.skip(!forked);
        euint64 sum = inMemory.sum();
        fhevm.createSelectFork(arbitrum, blockNumber);
        SumDapp onFork = new SumDapp(fhevm.protocol());

        vm.expectRevert(
            abi.encodeWithSignature(
                "CleartextErrorHandleChainIdMismatch(bytes32,uint64,uint64)", euint64.unwrap(sum), 31337, 42161
            )
        );
        onFork.addOneTo(sum);
    }
}

/// A fork of a chain that runs FHEVM uses the chain's own contracts, at other addresses: the in-memory use does
/// not show on it.
contract InMemoryUseThenAFheVmChainTest is TestFhevm {
    function test_aFheVmChainFork_holdsNoRecordOfTheInMemoryStack() public {
        vm.skip(!ForkBlocks.enabled("sepolia"));
        FhevmChain memory sepolia = ForkBlocks.withPrivateRpc(getFhevmChain("testnet", "sepolia"), "sepolia");
        uint256 sepoliaBlock = ForkBlocks.pinnedOrRecent(sepolia.rpcUrl, "SEPOLIA_FORK_BLOCK");
        SumDapp inMemory = new SumDapp(fhevm.protocol());
        inMemory.computeSum();
        euint64 sum = inMemory.sum();
        assertTrue(hasPlaintext(sum), "recorded in memory");

        fhevm.createSelectFork(sepolia, sepoliaBlock);

        assertFalse(hasPlaintext(sum), "the Sepolia stack holds no record of the in-memory stack");
    }
}
