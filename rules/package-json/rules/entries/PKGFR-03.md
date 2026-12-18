---
id: PKGFR-03
tag: GAP
group: package.json fields
short: 'Each package.json listed by PKGFD-01 has every top-level field that `npm-manifest.json#packageJson.<kind>.required` names for the `kind` of its key, and none that `….excluded` names (`license` of a published package: NR-53); every kind has its pair.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - PKGFI-11
---

## Rule

Terms: PKGFD-01 listed package.json, TOPOD-03 workspace manifest, TOPOD-06 published package.

Scope: every PKGFD-01 listed package.json, with the `npm-manifest.json#packages.<key>.kind` of its key,
`./fhevm-npm-cli list-packages --root {param:root}`. The pair of a kind is `npm-manifest.json#packageJson.<kind>`: its
`required` and `excluded` lists.

**PKGFR-03.1** Each field that `npm-manifest.json#packageJson.<kind>.required` names is a top-level key of the file.

**PKGFR-03.2** No field that `npm-manifest.json#packageJson.<kind>.excluded` names is a top-level key of the file.

**PKGFR-03.3** `npm-manifest.json#packageJson` has a pair for every kind.

**PKGFR-03.4** A `required` or `excluded` list of `npm-manifest.json#packageJson.<kind>` never changes to make a
listed package.json pass PKGFR-03.1 or PKGFR-03.2.

Not PKGFR-03: a missing `license` of a published package, NR-53; `private`, DISTR-05.1; the value of `version`,
VERSR-02.1 and TOPOR-04.3; the value of `name`, no rule yet (TOPOI-17 plans one in TOPOR-04); a field in both lists of
a kind, which the manifest loader refuses (TOPOR-02.6).
