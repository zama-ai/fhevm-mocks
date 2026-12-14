---
title: Unknown handles on a fork
description: Why a fork holds handles with no cleartext, and in which order the fork answers a read of one.
---

# Unknown handles on a fork

A forked chain holds encrypted values that the chain computed before the fork, such as an existing holder's balance.
The chain's coprocessors hold their ciphertexts, but the test's cleartext stack holds no cleartext for them. The handle
of such a value is an **unknown handle**.

The in-memory stack has no unknown handle, because it computed every value it holds. Unknown handles exist only on a
fork, and the cheats that answer for them work only on a fork.

## The store of a fork

The cleartext stack keeps each value's cleartext next to its handle, in a **store**. On a fork, the store starts empty.
It then holds the cleartext of each value that the fork computes, and of each value that the test states with
`forkUnknown`. A value that the chain computed before the fork is not in the store.

## Where the fork looks for a value

Each read of a handle goes through the same steps, in this order:

1. **The store.** When the store holds the handle's cleartext, the read returns it.
2. **A value that the fork computed.** The fork records each handle that it computes. When the fork computed the handle
   but the store has no cleartext for it, the stack lost a value, and the read reverts with
   `CleartextErrorUnrecordedResult`. This is a fault of the stack, not of the test.
3. **An unknown handle.** When the fork did not compute the handle and the store has no cleartext for it, the handle is
   unknown, and the **fork unknown policy** of its type decides what the read returns.

The steps apply to every read: `plaintextOf`, a decryption with `decrypt` or `decryptPublic`, and an input of an FHE
operation that a contract runs. When a contract computes `FHE.add(balance, amount)` on an unknown `balance`, the
operation reads `balance` as the test would. The fork then computes and stores the result, so the result is known.

## Fork unknown policies

A fork unknown policy says what an unknown handle of one type reads as. Each type has its own policy on each fork, set
with a cheat. A new fork starts with the Revert policy for every type:

| Policy | Set with | A read of an unknown handle |
| --- | --- | --- |
| Revert, the policy at the start of each fork | `forkUnknownRefuseEuint32()` and the others, `forkUnknownRefuse()` | reverts with `CleartextErrorUnknownHandle`, which names the handle and its type |
| Fixed | `forkUnknownDefaultEuint32(value)` and the others | returns `value` |
| Derived | `forkUnknownDeterministic()`, for every type | returns `keccak256` of the handle, cut to the type: the same handle always reads the same value |

A value in the store always comes first: the fork asks the policy only for an unknown handle.

## A policy answers, but stores nothing

A policy returns a value for a read but does not write it to the store. `hasPlaintext` and `tryPlaintextOf` look only
in the store, so they answer whether the store holds a value, not whether a read returns one:

<!-- source: test/examples/cheatsSafe/ForkUnknown.t.sol#policyStoresNothing -->

```solidity
function test_hasPlaintextIgnoresTheForkUnknownPolicy() public {
    vm.skip(!forked);
    fhevm.createSelectFork(sepolia, blockA);
    euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

    forkUnknownDefaultEuint32(32);
    assertEq(plaintextOf(inherited), 32);

    assertFalse(hasPlaintext(inherited));
    (bool exists,) = tryPlaintextOf(inherited);
    assertFalse(exists);
}
```

## One store and one set of policies per fork

The store and the policies belong to the fork. A new fork from `fhevm.createSelectFork` starts with an empty store, and
every type refuses. `fhevm.selectFork` back to a fork finds that fork's statements and policies as the test left them.
After `fhevm.rollFork`, the test states the values again.

## Learn more

- [Handle values from before the fork](../guides/forking/handle-values-from-before-the-fork.md)
- [Local and forked stacks](local-and-forked-stacks.md)
