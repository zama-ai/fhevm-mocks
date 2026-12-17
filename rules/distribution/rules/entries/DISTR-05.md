---
id: DISTR-05
tag: HOLD
group: Declaration
short: An npm-published entry's `package.json` does not set `private`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-04 npm-distributed package.

Scope: `private` in the `package.json` of every distribution entry. Level: CEL.

**DISTR-05.1** A DISTD-04 npm-published entry does not set `private`.

NR-09 cites this rule for `private`.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-05 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: DISTR-05 holds. Exit 1: findings. Exit 2: not decided. The
expression is `rules/distribution/checks/DISTR-05.1.cel`, listed in `fhevm-npm/cel/npm-manifest.rules.json`.
