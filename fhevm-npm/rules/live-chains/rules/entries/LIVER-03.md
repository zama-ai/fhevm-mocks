---
id: LIVER-03
tag: GAP
group: Live chains
short: Each FHETest deployment is seeded at or after its deploy block, matches `fhevm-chains.config.json`, holds every pinned `forge-fhevm-std` fork block at or after its seed block, and equals `FHETestFixtures.sol`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - LIVEI-04
---

## Rule

Terms: LIVED-01 chains config, LIVED-03 FHETest deployment.

Scope: every LIVED-03 FHETest deployment in `{param:root}/fhetest-deployments.json`, compared offline with
`fhevm-chains.config.json`, `ALL_TESTS.json`, and `FHETestFixtures.sol`.

**LIVER-03.1** Each FHETest deployment has `seededAtBlock >= deployedAtBlock`.

**LIVER-03.2** Each FHETest deployment's `<group>` and `<host>` exist in `fhevm-chains.config.json`, and its `chainId`
equals that host's `id`.

**LIVER-03.3** Every test of `forge-fhevm-std` in `ALL_TESTS.json` with a pinned numeric `block` on a `forge-fork`
chain that has a matching `(group, chainId)` FHETest deployment pins `block >= seededAtBlock`.

**LIVER-03.4** `foundry/forge-fhevm-std/test/shared/FHETestFixtures.sol` equals the fresh render of
`fhetest-deployments.json`.
