---
id: LIVER-04
tag: HOLD
group: Live chains
short: On chain, each FHETest deployment has no code before `deployedAtBlock`, code at it, missing seeded values before `seededAtBlock`, all seeded values at it, and matching `CONTRACT_NAME()`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: LIVED-03 FHETest deployment.

Scope: every LIVED-03 FHETest deployment in `{param:root}/fhetest-deployments.json`, proved on its live chain over
archive RPC.

**LIVER-04.1** The RPC serves `chainId`, `deployedAtBlock >= 1`, `eth_getCode` is empty at `deployedAtBlock - 1`, and
returns code at `deployedAtBlock`.

**LIVER-04.2** At `seededAtBlock`, `hasHandleOf(sender, type)` is true for every `FheType` that `initFheTest` seeds;
when `seededAtBlock - 1 >= deployedAtBlock`, it is false for at least one of them at `seededAtBlock - 1`.

**LIVER-04.3** At `seededAtBlock`, `CONTRACT_NAME()` returns `contractName` without reverting or answering empty.
