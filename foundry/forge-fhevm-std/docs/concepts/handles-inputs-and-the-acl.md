---
title: Handles, inputs and the ACL
description: What a handle holds in a test, why an input belongs to one contract and one user, and what the cheats bypass.
---

# Handles, inputs and the ACL

Three ideas of the protocol shape every FHEVM test: the handle, the encrypted input, and the permissions of the ACL.
This page says what each one means in a test of `@fhevm/forge`.

## Handles

An encrypted value, as an `euint32`, holds a handle: a 32-byte reference to the value, never the value itself. The
handle also carries the type of the value and the chain id. The
[Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles) page of the protocol docs describes
the format.

In a test, the cleartext stack stores the cleartext of each value next to the handle of the value. So a test can
decrypt a value, as a user would, or read the value directly, as no user can.

## Encrypted inputs

A user sends an encrypted value to a contract as an external handle and an input proof. In a test,
`encryptUint32(5, address(counter), alice)` builds both. The proof binds the input to one contract and one user:

- the contract that calls `FHE.fromExternal` must be `counter`;
- the sender of the transaction must be Alice.

Any other pair is refused with `InvalidSigner`. One proof can carry several values, built with `encryptValues`.
[Encrypt inputs](../guides/testing/encrypt-inputs.md) shows each form.

## The ACL

The ACL records who may use each handle. A contract grants the permissions:

| The contract calls | The permission |
| --- | --- |
| `FHE.allowThis(handle)` | The contract may compute on the handle in a later transaction. |
| `FHE.allow(handle, account)` | `account` may use the handle, and decrypt the handle. |
| `FHE.allowTransient(handle, account)` | `account` may use the handle until the end of the current transaction. |
| `FHE.makePubliclyDecryptable(handle)` | Anyone may decrypt the handle. Nobody can undo the call. |

A new handle starts with a transient permission, as `FHE.allowTransient` grants, for the contract that computed the
handle. A computation on a handle with no permission reverts with `ACLNotAllowed`. A user decryption needs the
permission of the reader and of the contract; a public decryption needs a handle that the contract made public.
[Access Control List](https://docs.zama.org/protocol/solidity-guides/smart-contract/acl) describes every function.

## What the cheats bypass

Some functions of `@fhevm/forge` are cheats: they do what no user can do, to make a test easier to write.

| Cheat | What it bypasses |
| --- | --- |
| `plaintextOf`, `tryPlaintextOf`, `hasPlaintext` | The ACL: they read a value that no account may decrypt. |
| `forkUnknown` | The coprocessors: the test states the value of a handle that the forked chain computed. |
| `disableHCUDepthLimit`, `disableHCULimits` | The HCU caps of the protocol. |

The cheats never change what your contract checks: `FHE.fromExternal` still verifies the proof, and the ACL still
refuses a computation with no permission. A test that reads a value with `plaintextOf` proves the computation, not that
an account may read the value. To test a permission, decrypt.

## Learn more

- [Read values without permission](../guides/testing/read-values-without-permission.md)
- [Test permissions and reverts](../guides/testing/test-permissions-and-reverts.md)
- [Cleartext stack](cleartext-stack.md)
