---
id: DISTR-02
tag: GAP
group: Declaration
short: A copy of the previous generation is never distributed; every other published entry is.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-03
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-06 published package, DISTD-01 distribution entry, DISTD-14 origin.

Scope: every entry of the workspace manifest's `packages`, and the `path` of each `generations.<family>.previous`.
Level: CEL.

**DISTR-02.1** No entry inside the `path` of a `previous` carries `distribution`.

**DISTR-02.2** Every `kind: published` entry outside every `previous` `path` carries `distribution`.

Not DISTR-02: what the copy holds, NR-27.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-02 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-02 holds. Exit 1: findings. Exit 2: not decided. Each sub-rule is an expression in
`rules/distribution/checks/<sub-rule>.cel`, listed in `fhevm-npm/cel/npm-manifest.rules.json`.
