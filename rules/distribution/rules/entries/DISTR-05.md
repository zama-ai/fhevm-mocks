---
id: DISTR-05
tag: GAP
group: Declaration
short: An npm-published entry's `package.json` does not set `private`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DISTI-03
---

## Rule

Terms: DISTD-01 distribution entry, DISTD-04 npm-distributed package.

Scope: `private` in the `package.json` of every distribution entry. Level: CEL.

**DISTR-05.1** A DISTD-04 npm-published entry does not set `private`.

NR-09 cites this rule for `private`.

## Check

Script: `./fhevm-npm-cli check --rule DISTR-05 --root {param:root}`, run from the validator's repository; until its
issues are closed, it exits 2 and names them. Each line is one finding, under the sub-rule ID it starts with. Exit 0:
DISTR-05 holds. Exit 1: findings. Exit 2: not decided. The expression is `rules/distribution/checks/DISTR-05.1.cel`,
listed in `fhevm-npm/cel/npm-manifest.rules.json`.

Until then: `rules/distribution/checks/DISTR-05.sh {param:root}`, run from the validator's repository. It runs
`check names`, which reads `kind: published`, finds `private: true` but not `private: false`, and prints NR-09; exit 0
proves nothing on the open issues.
