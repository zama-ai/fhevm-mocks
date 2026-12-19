---
id: LIVED-03
tag: STABLE
group: Live chains
name: FHETest deployment
aliases: []
short: An entry of `fhetest-deployments.json` under `networks.<group>.<host>` recording a live FHETest contract and its deploy and seed blocks.
---

## Definition

An FHETest deployment is one entry of `fhetest-deployments.json` at the TOPOD-01 workspace root, filed under
`networks.<group>.<host>`. It records `chainId`, `address`, `contractName`, `sender`, `deployedAtBlock`, and
`seededAtBlock`.

## Test

`./fhevm-npm-cli check fhetest-consistency -vv` lists each FHETest deployment it checks.
