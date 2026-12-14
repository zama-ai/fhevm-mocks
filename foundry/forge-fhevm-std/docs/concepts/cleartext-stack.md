---
title: Cleartext stack
description: What the cleartext FHEVM stack of @fhevm/forge replaces, what stays the same, and what a passing test does not prove.
---

# The cleartext stack

On a real network, coprocessors run the FHE computation off-chain, and the KMS, a set of key-management nodes, decrypts.
A unit test can reach neither. So `@fhevm/forge` runs your tests on a **cleartext FHEVM stack**: the protocol's FHEVM
contracts, with each encrypted value kept in cleartext next to its handle.

## What stays the same

- **Your contract.** It inherits `@fhevm/solidity/config/ZamaConfig.sol`'s configuration and calls the same `FHE`
  functions, as on any network.
- **The contracts and their addresses.** The stack deploys the ACL, the FHEVM executor, the input verifier, the KMS
  verifier, and the HCU limit at chain `31337`'s configured addresses.
  [Cleartext constants](../reference/cleartext-constants.md) lists them.
- **The permission checks.** The ACL refuses a computation or a decryption that the contract never allowed, with the
  protocol's error.
- **The proofs.** Input proofs and decryption proofs are real signatures, checked by the real verifiers. An input
  encrypted for Alice is refused when Bob sends it.
- **The handles.** A handle has the protocol's format, including the value's type and the chain id.
- **The HCU limits.** Each operation costs its homomorphic complexity units, and the per-transaction caps apply.
  [Measure HCU](../guides/testing/measure-hcu.md) shows how to read the cost of a call.

## What the stack replaces

| On a real network | In the cleartext stack |
| --- | --- |
| Coprocessors compute FHE operations on ciphertexts | The executor computes each operation on the cleartext values, and stores the result next to the new handle |
| The KMS decrypts with a threshold of nodes | The stack reads the stored cleartext, and signs the answer with keys that it holds |
| The relayer carries inputs and decryption requests | The test's SDK functions call the stack directly |
| Coprocessor and KMS signers with private keys | Signers derived from the stack's mnemonic |

## What a passing test does not prove

A passing test proves your contract's logic, the permissions it grants, and the proofs it checks. It does not prove the
protocol's off-chain part: the coprocessors, the KMS, the relayer, and the time a real decryption takes. Test that part
on a testnet.

Values are in cleartext in the test EVM, so a test proves nothing about how well a value is hidden.

## Where the stack runs

- **In memory**, by default: `TestFhevm`'s constructor deploys the stack before `setUp` runs.
- **On a fork**: `fhevm.createSelectFork` turns the forked chain's FHEVM contracts into a cleartext stack.
  [Local and forked stacks](local-and-forked-stacks.md) explains what changes.

## Learn more

- [Handles, inputs and the ACL](handles-inputs-and-the-acl.md)
- [Local and forked stacks](local-and-forked-stacks.md)
- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles)
