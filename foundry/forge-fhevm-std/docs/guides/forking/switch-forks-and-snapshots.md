---
title: Switch forks and snapshots
description: Use several forks in one test, roll a fork, take and revert snapshots, and keep the FHEVM stack on the active fork.
---

# Switch forks and snapshots

A test can create several forks, move between them, roll a fork to another block, and revert to a snapshot. The FHEVM
stack that the test uses must follow each move, and it follows only `fhevm` calls. `fhevm` is a member of the test
contract, like `vm`, so a test that inherits `TestFhevm` needs no import.

> [!WARNING]
> SDK functions are internal, so `vm.expectRevert` and `vm.prank` cannot target one: `vm.expectRevert(); decryptPublic(handle);` fails.
> [SDK functions and cheatcodes](../../concepts/sdk-functions-and-cheatcodes.md) shows how to write the test.

The tests on this page fork Sepolia, so set `SEPOLIA_RPC_URL` as in [Fork a public chain](fork-a-public-chain.md).
They share these names:

- `sepolia` is the `FhevmChain` of `getFhevmChain("testnet", "sepolia")`.
- `blockA` and `blockB` are two recent Sepolia blocks.
- `forked` is true when the run has a Sepolia RPC URL. `vm.skip(!forked)` skips the test otherwise.
- `FHE_TEST` is a contract deployed on Sepolia that stores one `euint32` handle per account, and `SENDER` is an account
  with a value in it. `_add(value)` encrypts `value` as `SENDER` and adds it to `SENDER`'s value.
- `LibFhevmProtocol.currentConfig()` returns the stack that the test points at: its `acl`, its `executor`, and
  `plaintexts`, the contract that holds its cleartexts.

## Create two forks and switch between them

`fhevm.createSelectFork(chain, block)` creates a fork, selects it, and points the test at `chain`'s stack.
`fhevm.selectFork(forkId)` moves to an existing fork and points the test at that fork's stack:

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
    // B does not know the value stated on A: state it again.
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(5); // B's InputVerifier accepts the proof because createSelectFork prepared B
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

Each fork keeps its own state and cleartexts. The two forks can also be on different chains, such as Sepolia and
Ethereum mainnet.

## Create a fork now, select it later

`fhevm.createFork(chain, block)` creates the fork without selecting it, so the test stays on its current stack. The
first `fhevm.selectFork` prepares the fork's stack and points the test at it:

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
    _add(337); // the first selection prepared the fork, so the proof is accepted
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

## Switch only through `fhevm`

A fork that the test creates or selects with `vm` leaves the FHEVM stack behind, and the next library call reverts with
`FORK DRIFT`:

<!-- source: test/fork/TwoForks.t.sol#switched-outside-fhevm -->

```solidity
function test_RevertIf_SwitchedOutsideFhevm() public {
    vm.skip(!forked);
    uint256 forkA = fhevm.createSelectFork(sepolia, blockA);
    uint256 forkB = fhevm.createSelectFork(sepolia, blockB);
    euint32 current = FHE_TEST.getEuint32Of(SENDER);

    vm.selectFork(forkA); // drift
    vm.expectRevert(bytes(LibFhevmFail.forkDrift(forkA, forkB)));
    this.forkUnknownExternally(current);

    fhevm.selectFork(forkA);
    forkUnknown(current, 1);
}
```

> [!NOTE]
> Neither Forge nor `fhevm` can deselect a fork, so after the first fork the in-memory stack is gone. Put in-memory work
> and fork work in separate tests: each test starts on the in-memory chain again.

## Roll a fork to another block

`fhevm.rollFork(block)` moves the active fork to another block. The library treats the result as a new fork: it
prepares the stack again and gives the fork a new cleartext store. A handle from before the roll has no cleartext any
more:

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
    vm.expectRevert();
    this.plaintextOfExternally(beforeRoll);

    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337); // accepted only because the roll registered the signers again
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337);
}
```

To roll a fork that is not active, call `fhevm.rollFork(forkId, block)`. The library prepares that fork again when the
test next selects it.

## Take and revert snapshots

`fhevm.snapshotState()` and `fhevm.revertToState(id)` work like the `vm` pair, and also put the test back on the stack
where it took the snapshot. Without a fork, the pair restores the contracts and their cleartexts:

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

`_increment(counter, value)` encrypts `value` as Alice and calls `counter.increment`.

A snapshot taken on a fork brings the test back to that fork from any other fork:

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

A snapshot taken before the first fork is out of reach once the test forks. `fhevm.revertToState` refuses it with
`CANNOT REVERT PAST A FORK` and leaves the test on the fork, which keeps working:

<!-- source: test/fork/ForkSnapshot.t.sol#snapshot-predates-fork -->

```solidity
function test_RevertIf_TheSnapshotPredatesTheFork() public {
    vm.skip(!forked);
    uint256 snap = fhevm.snapshotState();
    fhevm.createSelectFork(sepolia, blockA);

    vm.expectRevert(bytes(LibFhevmFail.cannotRevertPastFork(snap)));
    this.revertExternally(snap);

    assertTrue(fhevm.isForked(), "still on the fork");
    assertEq(LibFhevmProtocol.currentConfig().acl, sepolia.acl);
    forkUnknown(FHE_TEST.getEuint32Of(SENDER), 1000);
    _add(337);
    assertEq(decryptPublic(FHE_TEST.getEuint32Of(SENDER)), 1337, "the fork still works");
}
```

> [!WARNING]
> Take every snapshot with `fhevm.snapshotState()`. `fhevm.revertToState` refuses a `vm.snapshotState()` id with
> `UNKNOWN SNAPSHOT`, and the raw `vm` pair across a fork makes the next library call revert with `FORK DRIFT`.

## Learn more

- [Handle values from before the fork](handle-values-from-before-the-fork.md)
- [Local and forked stacks](../../concepts/local-and-forked-stacks.md)
- [API reference](../../../reference/)
