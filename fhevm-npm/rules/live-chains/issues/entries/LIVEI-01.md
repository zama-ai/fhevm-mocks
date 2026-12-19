---
id: LIVEI-01
tag: TODO
group: Code
title: Hand-written deployed-address copies are unchecked
severity: critical
short: '`DebugZamaConfig.sol` and `hardhat/v2/e2e/test/sepolia/addresses.ts` hold deployed addresses that no check compares with `fhevm-chains.config.json`.'
---

## Gap

`foundry/forge-fhevm-std/pkg/src/config/DebugZamaConfig.sol` and `hardhat/v2/e2e/test/sepolia/addresses.ts` carry
hand-written deployed FHEVM addresses that neither read `fhevm-chains.config.json` at runtime nor are compared with
it by any check.

## Fix

A test fails first on a drifted address in each file. Then either make each file read `fhevm-chains.config.json` or
compare it in `decideLiver02`.

Affects LIVER-02.3.
