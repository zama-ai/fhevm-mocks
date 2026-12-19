---
id: LIVEI-02
tag: TODO
group: Books
title: Keeping devnet out of the published table overlaps with FR-45
severity: low
short: Both `LIVER-02.2` and `FR-45` forbid `devnet` entries in `StdFhevmChains.sol`.
---

## Gap

`FR-45` in `rules/forge-fhevm-std/rules/` also requires `StdFhevmChains.sol` to hold no `devnet` entry. Until
`forge-fhevm-std` moves to a rule book, the two rules overlap.

## Fix

When `forge-fhevm-std` migrates to a rule book, have its rule cite `LIVER-02.2` for the table placement and keep the
rest of `FR-45` (comments, docs, public API) in that book.

Affects LIVER-02.2.
