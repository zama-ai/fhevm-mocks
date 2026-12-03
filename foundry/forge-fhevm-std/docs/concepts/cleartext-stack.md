---
title: Cleartext stack
description: What the cleartext FHEVM stack of @fhevm/forge replaces, what stays the same, and what a passing test does not prove.
---

# The cleartext stack

On a real network, the FHE computation runs off-chain on coprocessors, and a decryption goes through the KMS, a set of
key-management nodes. A unit test can reach neither. So `@fhevm/forge` runs your tests on a **cleartext FHEVM stack**:
the FHEVM contracts of the protocol, with every encrypted value kept in cleartext next to its handle.

## What stays the same

- **Your contract.** The contract inherits the configuration of `@fhevm/solidity/config/ZamaConfig.sol`, as on any
  network, and calls the same `FHE` functions.
- **The contracts and their addresses.** The stack deploys the ACL, the FHEVM executor, the input verifier, the KMS
  verifier, and the HCU limit at the addresses that the configuration of chain `31337` gives.
  [Cleartext constants](../reference/cleartext-constants.md) lists them.
- **The permission checks.** The ACL refuses a computation or a decryption that the contract never allowed, with the
  error of the protocol.
- **The proofs.** An input proof and a decryption proof are real signatures, checked by the real verifiers. An input
  encrypted for Alice is refused when Bob sends the input.
- **The handles.** A handle has the format of the protocol: the type of the value and the chain id are part of the
  handle.
- **The HCU limits.** Each operation costs its homomorphic complexity units, and the caps of a transaction apply.

## What the stack replaces

| On a real network | In the cleartext stack |
| --- | --- |
| Coprocessors compute FHE operations on ciphertexts | The executor computes each operation on the cleartext values, and stores the result next to the new handle |
| The KMS decrypts with a threshold of nodes | The stack reads the stored cleartext, and signs the answer with keys that the stack holds |
| The relayer carries inputs and decryption requests | The SDK functions of the test call the stack directly |
| Coprocessor and KMS signers with private keys | Signers derived from a mnemonic of the stack |

## What a passing test does not prove

A passing test proves the logic of your contract, the permissions that the contract grants, and the proofs that the
contract checks. A passing test does not prove the off-chain part of the protocol: the coprocessors, the KMS, the
relayer, and the time that a real decryption takes. Test that part on a testnet.

The values of a test are in cleartext in the test EVM. A test proves nothing about how well a value is hidden.

## Where the stack runs

- **In memory**, by default: the constructor of `TestFhevm` deploys the stack before `setUp` runs.
- **On a fork**: `fhevm.createSelectFork` turns the FHEVM contracts of the forked chain into a cleartext stack.
  [Local and forked stacks](local-and-forked-stacks.md) explains what changes.

## Learn more

- [Handles, inputs and the ACL](handles-inputs-and-the-acl.md): what a handle holds, and what a permission allows.
- [Handles](https://docs.zama.org/protocol/solidity-guides/smart-contract/handles), in the protocol docs.
