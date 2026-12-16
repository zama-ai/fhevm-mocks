---
id: TOPOI-04
tag: TODO
group: Code
title: Vendored source resolved from the repository root
short: The inventory check resolves a string vendored[].source from the repository root, not the workspace root.
---

## Gap

`fhevm-npm/base/checks/inventory.ts` resolves a string `vendored[].source` from the repository root, and checks it
against that root. TOPOR-01.3 resolves it from the workspace root, and TOPOR-06.1 forbids a check to use the repository
root.

## Fix

Add a test where the workspace root lies below the repository root, failing first, then resolve the source from the
workspace root.

Affects TOPOR-01.3, TOPOR-06.1.
