---
id: LIVEI-03
tag: TODO
group: Code
title: check forge-std-chains omits FhevmPrivateGroups.sol, reference tables, and defaultFhevmGroup
severity: high
short: '`Makefile` `check-std-fhevm-chains` checks extra generated Solidity/doc faces that `fhevm-npm` does not check.'
---

## Gap

`inspectForgeStdChains` checks `StdFhevmChains.sol` and `DevnetChains.sol` against `fhevm-chains.config.json`, while
`FhevmPrivateGroups.sol`, the reference-page chain tables, and `defaultFhevmGroup` are checked only by
`make check-std-fhevm-chains` (`foundry/forge-fhevm-std/internal/cli/generateStdFhevmChains.ts --check`).

## Fix

A test fails first when `FhevmPrivateGroups.sol` or `defaultFhevmGroup` drifts. Then extend `LIVER-02.2` and
`decideLiver02` (or `inspectForgeStdChains`) to verify those generated faces as well.

Affects LIVER-02.2.
