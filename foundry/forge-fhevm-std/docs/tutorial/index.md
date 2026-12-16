---
title: Tutorial
description: Build FHECounter, an encrypted counter, and test FHECounter with @fhevm/forge, one step per page.
---

# Tutorial: an encrypted counter

In this tutorial, you build `FHECounter`, a counter whose value stays encrypted on-chain, and you test `FHECounter`
with `@fhevm/forge`. The tutorial takes about 20 minutes.

At the end, you can:

- turn a plain Solidity contract into a confidential contract, with the encrypted types and the `FHE` library;
- give an account the right to decrypt a value;
- encrypt an input in a test, send the input as the right account, and decrypt the result;
- make a value accessible to everyone, so that anyone can decrypt the value, with public decryption;
- read the two errors that a new FHEVM test meets most often.

## Before you start

- A Foundry project with `@fhevm/forge` installed: see [Installation](../installation.md).
- Experience with Solidity and Forge tests.

## The pages

1. [First contract](first-contract.md): write `FHECounter`.
2. [First test](first-test.md): encrypt, call, and decrypt.
3. [Public decryption](public-decryption.md): make `_count` public.
4. [Reading an error](reading-an-error.md): the wrong sender, and the wrong reader.
