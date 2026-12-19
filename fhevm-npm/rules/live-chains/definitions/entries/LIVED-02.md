---
id: LIVED-02
tag: STABLE
group: Live chains
name: Deployed-address copy
aliases: []
short: Any workspace file outside `fhevm-chains.config.json` that carries deployed FHEVM host, gateway, or relayer addresses.
---

## Definition

A deployed-address copy is any file in the workspace other than LIVED-01 `fhevm-chains.config.json` that embeds
deployed FHEVM host-contract addresses, gateway addresses, or relayer URLs — whether generated from the config or
written by hand.

## Test

`./fhevm-npm-cli check forge-std-chains -vv` lists the checked entries of `StdFhevmChains.sol` and
`DevnetChains.sol`; `./fhevm-npm-cli generate chain-constants --check` checks `common-vendored/src/fhevm-chains.ts`.
