---
id: TOPOI-13
tag: TODO
group: Code
title: A workspace path passed as a pathspec
short: forge-fhevm-std-parity.ts passes the workspace path foundry/forge-fhevm-std/pkg as a git pathspec.
---

## Gap

`fhevm-npm/base/checks/forge-fhevm-std-parity.ts` passes `PACKAGE_PATHSPEC`, the workspace path
`foundry/forge-fhevm-std/pkg`, as a git pathspec read from the repository root.

## Fix

Add a test where the workspace root lies below the repository root, failing first, then build the pathspec from the
workspace root.

Affects TOPOR-06.1.
