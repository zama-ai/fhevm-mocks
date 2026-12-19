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

Scope: `private` in the `package.json` of every distribution entry.

**DISTR-05.1** A DISTD-04 npm-published entry does not set `private`.

NR-09 cites this rule for `private`.
