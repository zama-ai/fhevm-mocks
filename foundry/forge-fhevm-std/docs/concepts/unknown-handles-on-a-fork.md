---
title: Unknown handles on a fork
description: Why a fork holds handles with no cleartext, in which order the fork answers a read of one, and which cheat to pick.
---

# Unknown handles on a fork

A forked chain holds encrypted values that the chain computed before the fork, as the balance of an existing holder.
The coprocessors of the chain hold their ciphertexts; the cleartext stack of the test holds no cleartext for them. A
handle of such a value is an **unknown handle**.

The in-memory stack has no unknown handle: the stack computed every value it holds. Unknown handles exist only on a
fork, and the cheats that answer for them work only on a fork.

## The store of a fork

The cleartext stack keeps the cleartext of each value next to the handle of the value, in a **store**. On a fork, the
store starts empty. The store then holds the cleartext of each value that the fork computes, and of each value that the
test states with `forkUnknown`. A value that the chain computed before the fork is not in the store.

## Where the fork looks for a value

Each read of a handle goes through the same steps, in this order:

1. **The store.** When the store holds the cleartext of the handle, the read returns that cleartext.
2. **A value that the fork computed.** The fork records each handle that it computes. When the fork computed the handle
   but the store has no cleartext for the handle, the stack lost a value: the read reverts with
   `CleartextErrorUnrecordedResult`. This is a fault of the stack, not of the test.
3. **An unknown handle.** When the fork did not compute the handle and the store holds no cleartext for the handle, the
   handle is unknown, and what the read returns depends on the **fork unknown policy** of the type of the handle.

The steps apply to every read: `plaintextOf`, a decryption with `decrypt` or `decryptPublic`, and an input of an FHE
operation that a contract runs. So when a contract computes `FHE.add(balance, amount)` on an unknown `balance`, the
operation reads `balance` as the test reads it. The fork then computes the result, and stores the result: the result
is known.

## Fork unknown policies

A fork unknown policy is the rule that says what an unknown handle of one type reads as. Each type has its own policy
on each fork, and the test sets the policy with a cheat. A new fork starts with the Revert policy for every type:

| Policy | Set with | A read of an unknown handle |
| --- | --- | --- |
| Revert, the policy at the start of each fork | `forkUnknownRefuseEuint32()` and the others, `forkUnknownRefuse()` | reverts with `CleartextErrorUnknownHandle`, which names the handle and its type |
| Fixed | `forkUnknownDefaultEuint32(value)` and the others | returns `value` |
| Derived | `forkUnknownDeterministic()`, for every type | returns `keccak256` of the handle, cut to the type: the same handle always reads the same value |

A value in the store always comes first: the fork asks the policy only for an unknown handle.

## A policy answers, but stores nothing

A policy returns a value for a read, but does not write the value to the store. `hasPlaintext` and `tryPlaintextOf`
look only in the store:

<!-- source: test/examples/cheatsSafe/ForkUnknown.t.sol#policyStoresNothing -->

```solidity
function test_hasPlaintextIgnoresTheForkUnknownPolicy() public {
    vm.skip(!forked);
    fhevm.createSelectFork(sepolia, blockA);
    euint32 inherited = FHE_TEST.getEuint32Of(SENDER);

    // Every unknown `euint32` handle reads as 32.
    forkUnknownDefaultEuint32(32);

    // A read returns the value of the policy.
    assertEq(plaintextOf(inherited), 32);

    // The store holds no value for `inherited`: `hasPlaintext` and `tryPlaintextOf` answer false.
    assertFalse(hasPlaintext(inherited));
    (bool exists,) = tryPlaintextOf(inherited);
    assertFalse(exists);
}
```

`hasPlaintext` and `tryPlaintextOf` answer whether the store holds a value, not whether a read returns one. Here the
Fixed policy of `euint32` returns 32 for `inherited`, but the store holds no value for `inherited`, so both answer
false.

## One store and one set of policies per fork

The store and the policies belong to the fork. A new fork from `fhevm.createSelectFork` starts with an empty store, and
every type refuses. `fhevm.selectFork` back to a fork finds the statements and the policies of that fork as the test
left them. After `fhevm.rollFork`, state the values again.

## Which cheat to pick

| The test needs | Use |
| --- | --- |
| The real value of a few handles: a balance read on a block explorer, an amount sent to a new wallet | `forkUnknown(value, clear)` |
| A value for every unknown handle of a type, and one value fits them all | `forkUnknownDefaultEuint32(value)` and the others |
| A value for every unknown handle, and the values do not matter | `forkUnknownDeterministic()` |
| A revert on every handle that the test forgot to state | the start of the fork, or `forkUnknownRefuse()` |

A stated value or a policy is an assumption of the test: a passing test proves the logic of the contract for that
value, not for the real value on the chain. State only a value that you can justify.

## Learn more

- [Handle values from before the fork](../guides/where-tests-run/handle-values-from-before-the-fork.md): each cheat, with
  a test.
- [Local and forked stacks](local-and-forked-stacks.md): what changes when a test forks.
