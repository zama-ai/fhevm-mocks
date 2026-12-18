---
id: GENED-01
tag: EVOLVING
group: Generations
name: Generation family
aliases: []
short: A set of dev packages, one for each generation, whose payloads all publish one npm name.
---

## Definition

A generation family is a set of TOPOD-08 dev packages, one for each generation of the protocol (D-02), whose
TOPOD-06 published payloads all publish the same npm name. Each generation is a folder directly below the family
folder, named after the generation. `npm-manifest.json#generations` has one key for each family: its folder.

## Test

`./fhevm-npm-cli check generations -vv` prints one line for each family: its folder, and its GENED-02 live
generations.

## Examples

- ✅ `host-contracts-cleartext`: one dev package for each generation, and every payload publishes
  `@fhevm/host-contracts-cleartext`.
- ❌ `hardhat/v2/plugin` and `hardhat/v3/plugin`: their folders follow the major versions of Hardhat, and their
  payloads publish two names.
- ❌ `common`: one shared helper, in one folder.
