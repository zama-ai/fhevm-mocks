---
id: DEPSR-05
tag: GAP
group: Dependencies
short: Per-group dependencies stay in members, siblings in a dependency group declare identical specs, and every dependency section is alphabetically ordered.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - DEPSI-09
  - DEPSI-10
---

## Rule

Terms: TOPOD-01 workspace root, TOPOD-03 workspace manifest, TOPOD-04 installation root, TOPOD-06 published package,
TOPOD-11 standalone project, TOPOD-13 private development package, DEPSD-03 dependency group.

Scope: every package keyed in TOPOD-03 (including `{param:root}`) in `{param:root}`.

**DEPSR-05.1** A dependency whose spec differs across DEPSD-03 dependency groups stays in the member packages and is
not declared in `{param:root}/package.json`. Distinct DEPSD-03 dependency groups that carry incompatible major versions
of a shared dependency use distinct TOPOD-04 installation roots.

**DEPSR-05.2** Within one DEPSD-03 dependency group, every TOPOD-13 private development package declares the same spec
for every shared dependency (relative `file:` links compared by resolved target directory). For each `peerDependencies`
entry of a TOPOD-06 published package in the group, every TOPOD-11 standalone consumer in that group that declares that
dependency uses a version or range satisfying that peer range.

**DEPSR-05.3** Every dependency section (`dependencies`, `devDependencies`, `peerDependencies`, `optionalDependencies`)
in every TOPOD-03 `package.json` (including `{param:root}/package.json`) lists its keys in alphabetical order.
