---
id: DISTR-02
tag: HOLD
group: Declaration
short: A copy of the previous generation is never distributed; every other published entry is.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-06 published package, DISTD-01 distribution entry, DISTD-14
previous-generation origin.

Scope: every entry of the workspace manifest's `packages`, and the `path` of each `generations.<family>.previous`.

**DISTR-02.1** No entry inside the `path` of a `previous` carries `distribution`.

**DISTR-02.2** Every `kind: published` entry outside every `previous` `path` carries `distribution`.

Not DISTR-02: what the copy holds, NR-27.
