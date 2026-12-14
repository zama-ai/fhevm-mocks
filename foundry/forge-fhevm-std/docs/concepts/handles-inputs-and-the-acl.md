---
title: Handles, inputs and the ACL
description: What a handle holds in a test, why an input belongs to one contract and one user, and what the cheats bypass.
---

# Handles, inputs and the ACL

## Handles hold cleartext in a test

An encrypted value, such as an `euint32`, holds a handle: a 32-byte reference, never the value itself. The cleartext
stack stores each value's cleartext next to its handle. So a test can decrypt a value as a user would, or read it
directly, as no user can.

## An input proof binds one contract and one user

`encryptUint32(5, address(counter), alice)` returns an external handle and an input proof. The proof is valid only when
`counter` calls `FHE.fromExternal` and Alice sends the transaction. Any other pair reverts with `InvalidSigner`.

One proof can carry several values, built with `encryptValues`.
[Encrypt inputs](../guides/testing/encrypt-inputs.md) shows each form.

## The ACL applies as on a network

Your contract grants permissions with the `FHE.allow*` functions, and the stack's ACL checks them. A computation on a
handle with no permission reverts with `ACLNotAllowed`.

## What the cheats bypass

Some `@fhevm/forge` functions are cheats: they do what no user can do, to make a test easier to write.

| Cheat | What it bypasses |
| --- | --- |
| [`plaintextOf`, `tryPlaintextOf`, `hasPlaintext`](../guides/testing/read-values-without-permission.md) | The ACL: they read a value that no account may decrypt. |
| [`forkUnknown`](../guides/forking/handle-values-from-before-the-fork.md) | The coprocessors: the test states the value of a handle that the forked chain computed. |
| [`disableHCUDepthLimit`, `disableHCULimits`](../guides/testing/measure-hcu.md#lift-the-caps) | The protocol's HCU caps. |

The cheats never change what your contract checks: `FHE.fromExternal` still verifies the proof, and the ACL still
refuses a computation with no permission. A `plaintextOf` read proves the computation, not that an account may read the
value. To test a permission, decrypt.

## Learn more

- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles)
- [Encrypted inputs](https://docs.zama.org/protocol/solidity-guides/smart-contract/inputs)
- [Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl)
- [Test permissions and reverts](../guides/testing/test-permissions-and-reverts.md)
