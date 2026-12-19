---
id: LIVEI-06
tag: TODO
group: Code
title: Regenerating Solidity chain tables has no fhevm-npm-cli command
severity: medium
short: '`LIVEH-02` invokes `make generate` because `fhevm-npm` has no command to regenerate the Solidity chain tables.'
---

## Gap

`fhevm-npm` provides `generate chain-constants` for the TypeScript face, but regenerating `StdFhevmChains.sol` and
`DevnetChains.sol` requires `make generate` (or `npm run generate:std-fhevm-chains` in `foundry/forge-fhevm-std`).

## Fix

Add a `./fhevm-npm-cli` command (or extend `generate chain-constants`) to regenerate the Solidity chain tables, then
update `LIVEH-02` to call only `./fhevm-npm-cli`.

Affects LIVER-02.2.
