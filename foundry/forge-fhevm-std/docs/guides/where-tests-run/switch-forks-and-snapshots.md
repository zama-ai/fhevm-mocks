---
title: Switch forks and snapshots
description: Use several forks in one test, roll a fork, take and revert snapshots, and keep the FHEVM stack on the active fork.
---

# Switch forks and snapshots

A test can create several forks, move between them, roll a fork to another block, and revert to a snapshot. The
FHEVM stack that the test encrypts against and decrypts from must follow each move. It follows only the calls of
`fhevm`, so use `fhevm.selectFork`, never `vm.selectFork`. `fhevm` is a member of the test contract, as `vm` is: a
test that inherits `TestFhevm` needs no import.

> [!WARNING]
> The SDK functions of `@fhevm/forge` are internal: `vm.expectRevert` and `vm.prank` cannot target one directly. A test
> that calls `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) explains why, and how to write
> the test.

The tests on this page fork Sepolia. They need an RPC URL: set `SEPOLIA_RPC_URL`, as in
[Fork a public chain](fork-a-public-chain.md). The names that the tests share:

- `sepolia` is the `FhevmChain` of `getFhevmChain("testnet", "sepolia")`.
- `blockA` and `blockB` are two recent blocks of Sepolia.
- `forked` is true when the run has an RPC URL for Sepolia. `vm.skip(!forked)` skips the test otherwise.
- `FHE_TEST` is a contract deployed on Sepolia that stores one `euint32` handle per account, and `SENDER` is an
  account with a value in `FHE_TEST`. `_add(value)` encrypts `value` as `SENDER` and adds it to the value of
  `SENDER`.
- `LibFhevmProtocol.currentConfig()` returns the stack that the test points at: its `acl`, its `executor`, and the
  contract that holds its cleartexts, `plaintexts`.

## Create two forks and switch between them

`fhevm.createSelectFork(chain, block)` creates a fork, selects the fork, and points the test at the stack of
`chain`. `fhevm.selectFork(forkId)` moves to a fork that already exists, and points the test at the stack of that
fork:

<!-- source: test/fork/TwoForks.t.sol#two-forks -->

```solidity
function test_decryptOnTheFirstForkAfterVisitingTheSecond() public {
    vm.skip(!forked);

    assertTrue(LibFhevmProtocol.currentConfig().isCleartext, "the local stack, before any fork");

    uint256 forkA = fhevm.createSelectFork(sepolia, blockA);
    assertEq(fhevm.activeFork(), forkA, "A is active");
    assertEq(block.number, blockA, "at A's block");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "A's stack is current, at once");
    assertEq(
        LibFhevmProtocol.currentConfig().plaintexts, sepolia.fhevmExecutor, "and its values come from its own stack"
    );
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337);
    euint32 sumA = FHE_TEST.getEuint32Of(SENDER);

    uint256 forkB = fhevm.createSelectFork(sepolia, blockB);
    assertTrue(forkA != forkB, "two forks");
    assertEq(fhevm.activeFork(), forkB, "B is active");
    assertEq(block.number, blockB, "at B's block");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "same stack on B");
    // B has its OWN replay: the pre-existing value seeded on A is not known here, so state it again.
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(5); // B's InputVerifier must accept our proof: B was prepared by createSelectFork
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1005, "on B");

    fhevm.selectFork(forkA);
    assertEq(fhevm.activeFork(), forkA, "back on A");
    assertEq(block.number, blockA, "at A's block again");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "A's stack is current again");
    assertEq(decryptPublic(sumA), 1337, "on A, after B");
    assertEq(
        euint32.unwrap(FHE_TEST.getEuint32Of(SENDER)), euint32.unwrap(sumA), "A's state is A's: B's add is not here"
    );
}
```

Each fork keeps its own state and its own cleartexts. Fork B does not know the value that the test stated on fork
A, so the test states the value again with `forkUnknown` on fork B. Back on fork A, `sumA` decrypts to 1337, and the
add of fork B is not there. Run the test:

```sh
forge test --match-path test/fork/TwoForks.t.sol --match-test '^test_decryptOnTheFirstForkAfterVisitingTheSecond\('
```

The two forks can also be on two different chains, as Sepolia and Ethereum mainnet. `fhevm.selectFork` then points
the test at the stack of the chain that it selects.

## Create a fork now, select it later

`fhevm.createFork(chain, block)` creates the fork and does not select it. The test stays on the stack where it was.
The first `fhevm.selectFork` prepares the stack of the fork and points the test at it:

<!-- source: test/fork/TwoForks.t.sol#create-fork-then-select -->

```solidity
function test_createForkThenSelectFork() public {
    vm.skip(!forked);
    uint256 forkA = fhevm.createFork(sepolia, blockA);
    assertTrue(LibFhevmProtocol.currentConfig().isCleartext, "not selected: still on the local stack");

    fhevm.selectFork(forkA);
    assertEq(fhevm.activeFork(), forkA);
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "pointed on first selection");
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337); // prepared on first selection: the proof is accepted
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

Run the test:

```sh
forge test --match-path test/fork/TwoForks.t.sol --match-test '^test_createForkThenSelectFork\('
```

## Switch only through `fhevm`

A fork that the test creates or selects with `vm` leaves the FHEVM stack behind. The next call of the library
reverts with a `FORK DRIFT` message:

<!-- source: test/fork/TwoForks.t.sol#switched-outside-fhevm -->

```solidity
function test_RevertIf_SwitchedOutsideFhevm() public {
    vm.skip(!forked);
    uint256 forkA = fhevm.createSelectFork(sepolia, blockA);
    uint256 forkB = fhevm.createSelectFork(sepolia, blockB);
    euint32 current = FHE_TEST.getEuint32Of(SENDER);

    vm.selectFork(forkA); // through vm: drift
    vm.expectRevert(bytes(LibFhevmFail.forkDrift(forkA, forkB)));
    this.forkUnknownExternally(current);

    fhevm.selectFork(forkA); // through fhevm: fine
    forkUnknown(current, 1);
}
```

Switch forks with `fhevm.selectFork`, never with `vm.selectFork`: after `vm.selectFork`, the next call of the library
reverts with FORK DRIFT. After `fhevm.selectFork(forkA)`, the same call works. Run the test:

```sh
forge test --match-path test/fork/TwoForks.t.sol --match-test '^test_RevertIf_SwitchedOutsideFhevm\('
```

> [!IMPORTANT]
> After the first fork, a test cannot go back to the in-memory chain, and its local cleartext stack is gone.
> Forge has no way to deselect a fork, and `fhevm` has none either. Put the in-memory work and the fork work in
> separate tests: each test starts on the in-memory chain again.

## Roll a fork to another block

`fhevm.rollFork(block)` moves the active fork to another block. The library treats the result as a new fork: it
prepares the stack again and gives the fork a new store of cleartexts. A handle from before the roll has no
cleartext any more:

<!-- source: test/fork/TwoForks.t.sol#roll-fork -->

```solidity
function test_rollForkIsAFreshForkAtAnotherBlock() public {
    vm.skip(!forked);
    fhevm.createSelectFork(sepolia, blockA);
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(1);
    euint32 beforeRoll = FHE_TEST.getEuint32Of(SENDER);
    address storeBefore = LibFhevmProtocol.currentConfig().cleartextDb;

    fhevm.rollFork(blockB);

    assertEq(block.number, blockB, "rolled");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl, "still pointed");
    assertTrue(LibFhevmProtocol.currentConfig().cleartextDb != storeBefore, "a new store for what is a new fork");
    vm.expectRevert(); // the pre-roll handle is unknown to the new stack, as to any fresh fork
    this.plaintextOfExternally(beforeRoll);

    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337); // accepted only if the signer sets were registered AGAIN after the roll
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

`fhevm.rollFork` makes a new fork at another block, with a new store: a handle from before the roll is unknown. The test
states the value of `SENDER` again after the roll, and the add then works. Run the test:

```sh
forge test --match-path test/fork/TwoForks.t.sol --match-test '^test_rollForkIsAFreshForkAtAnotherBlock\('
```

To roll a fork that is not active, call `fhevm.rollFork(forkId, block)`. The library prepares that fork again when
the test next selects it.

## Take and revert snapshots

`fhevm.snapshotState()` and `fhevm.revertToState(id)` work as the `vm` pair, and also put the test back on the stack
of the context where it took the snapshot. Without a fork, the pair restores the contracts and their cleartexts:

<!-- source: test/fork/ForkSnapshot.t.sol#nested-snapshots -->

```solidity
function test_inMemory_nestedSnapshots() public {
    FHECounterPublicDecrypt counter = new FHECounterPublicDecrypt();
    _increment(counter, 1);
    uint256 outer = fhevm.snapshotState();
    _increment(counter, 10); // 11
    uint256 inner = fhevm.snapshotState();
    _increment(counter, 100); // 111
    assertEq(decryptPublic(counter.getCount()), 111);

    fhevm.revertToState(inner);
    assertEq(decryptPublic(counter.getCount()), 11, "back to the inner snapshot");

    fhevm.revertToState(outer);
    assertEq(decryptPublic(counter.getCount()), 1, "back to the outer one");
}
```

`_increment(counter, value)` encrypts `value` as Alice and calls `increment` of `counter`, an
`FHECounterPublicDecrypt` that makes its count public. Run the test:

```sh
forge test --match-path test/fork/ForkSnapshot.t.sol --match-test '^test_inMemory_nestedSnapshots\('
```

A snapshot taken on a fork brings the test back to that fork, from any other fork:

<!-- source: test/fork/ForkSnapshot.t.sol#snapshot-from-another-fork -->

```solidity
function test_fork_revertToAForkSnapshotFromAnotherFork() public {
    vm.skip(!forked);
    uint256 forkA = fhevm.createSelectFork(sepolia, blockA);
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337);
    euint32 sumA = FHE_TEST.getEuint32Of(SENDER);
    uint256 snap = fhevm.snapshotState();

    uint256 forkB = fhevm.createSelectFork(sepolia, blockB);
    assertTrue(forkA != forkB);
    assertEq(block.number, blockB);

    fhevm.revertToState(snap);

    assertEq(fhevm.activeFork(), forkA, "back on A");
    assertEq(block.number, blockA, "at A's block");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl);
    assertEq(decryptPublic(sumA), 1337, "A's replay is intact");
}
```

Run the test:

```sh
forge test --match-path test/fork/ForkSnapshot.t.sol --match-test '^test_fork_revertToAForkSnapshotFromAnotherFork\('
```

A snapshot taken before the first fork is out of reach once the test forks. `fhevm.revertToState` refuses it with a
`CANNOT REVERT PAST A FORK` message, and leaves the test on the fork:

<!-- source: test/fork/ForkSnapshot.t.sol#snapshot-predates-fork -->

```solidity
function test_RevertIf_TheSnapshotPredatesTheFork() public {
    vm.skip(!forked);
    uint256 snap = fhevm.snapshotState();
    fhevm.createSelectFork(sepolia, blockA);

    vm.expectRevert(bytes(LibFhevmFail.cannotRevertPastFork(snap)));
    this.revertExternally(snap);

    // and the refusal left the fork alone: the test carries on exactly where it was
    assertTrue(fhevm.isForked(), "still on the fork");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl);
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337);
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337, "the fork still works");
}
```

A snapshot taken before a fork cannot be restored on the fork: `fhevm.revertToState` reverts with CANNOT REVERT PAST A
FORK, and the fork keeps working. Run the test:

```sh
forge test --match-path test/fork/ForkSnapshot.t.sol --match-test '^test_RevertIf_TheSnapshotPredatesTheFork\('
```

> [!WARNING]
> Take every snapshot with `fhevm.snapshotState()`. `fhevm.revertToState` refuses an id from `vm.snapshotState()`
> with an `UNKNOWN SNAPSHOT` message. With the raw `vm` pair across a fork, the next call of the library reverts
> with `FORK DRIFT`.

## Learn more

- [Handle values from before the fork](handle-values-from-before-the-fork.md): `forkUnknown`, which each fork needs
  again.
- [Local and forked stacks](../../concepts/local-and-forked-stacks.md): why a test cannot leave a fork.
- The [API reference](../../../reference/).
