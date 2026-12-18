---
id: DISTR-04
tag: HOLD
group: Declaration
short: No two distribution entries name the same `git.repository`.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, DISTD-01 distribution entry, DISTD-02 destination, VENDD-06 same GitHub
repository.

Scope: `git.repository` of every distribution entry.

**DISTR-04.1** No two entries of the workspace manifest have `git.repository` values that name the VENDD-06 same
GitHub repository. The schema pattern refuses a trailing `/`, so the expression drops only a trailing `.git`.
