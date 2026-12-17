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

Not PKGFR-03: a missing `license` of a published package, NR-53; `private`, DISTR-05.1; the value of `version`,
VERSR-02.1 and TOPOR-04.3; the value of `name`, no rule yet (TOPOI-17 plans one in TOPOR-04); a field in both lists of
a kind, which the manifest loader refuses (TOPOR-02.6).

To fix .1, .2: add the field to the file, or remove it; never edit a list to pass. To change a list: edit
`npm-manifest.json#packageJson.<kind>`, then the listed package.json files of that kind. Files of the previous
generation: R-04.

## Check

Script: `./fhevm-npm-cli check --rule PKGFR-03 --root {param:root}`; it decides .1 and .2. Each line is one finding,
under the sub-rule ID it starts with. Exit 0: .1 and .2 hold. Exit 1: findings. Exit 2: not decided, for a listed
package.json that the loader refuses. `./fhevm-npm-cli check package-json --root {param:root}` prints the same findings
under `NR-09`; the `NR-09` lines of `check names`, for `private: true`, are DISTR-05.1's (TOPOI-17). Hole: .3 has no
check, and a kind with no pair is unchecked (PKGFI-11). Level: TypeScript today; CEL once the check changes.
