---
id: DEPSI-03
tag: TODO
group: Dependencies
title: No check verifies foundry.toml#libs lists hoisted node_modules
severity: high
short: DEPSR-02.2 has no automated check ensuring `foundry.toml#libs` includes the installation root `node_modules`.
---

## Gap

Removing the installation root's `node_modules` from `foundry.toml#libs` passes all `fhevm-npm` checks and fails only
later during `forge build`.

Affects DEPSR-02.
