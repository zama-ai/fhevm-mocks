---
id: LIVED-04
tag: EVOLVING
group: Live chains
name: Live host chain
aliases: []
short: A `mainnet` or `testnet` `<group>.<host>` chain of `fhevm-chains.config.json` whose live host contracts are checked against vendored versions.
---

## Definition

A live host chain is a `mainnet` or `testnet` `<group>.<host>` entry of LIVED-01 `fhevm-chains.config.json` whose
deployed host contracts are compared on chain against the versions declared by the current GENED-02 live generation of
`host-contracts-cleartext`.

## Test

`./fhevm-npm-cli check host-contract-versions --chain __none__` exits non-zero on purpose and prints the checked live
host chains.
