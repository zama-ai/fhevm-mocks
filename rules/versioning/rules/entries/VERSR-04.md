---
id: VERSR-04
tag: HOLD
group: Versioning
short: A central version is never below the highest release of its package on the same `X.Y` line that `HEAD` reaches; a previous generation aside.
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: VERSD-01 central version, VERSD-04 release, VERSD-05 line.

Scope: each published package with a central version, as `./fhevm-npm-cli version list --root {param:root}` lists
them, except the packages of a previous generation (`npm-manifest.json#generations.<family>.previous.path`); and the
releases whose tag `HEAD` reaches.

**VERSR-04.1** A central version is never below the highest release of its package whose `X.Y` is the central
version's, in SemVer precedence. Equal is allowed.

**VERSR-04.2** `version apply` runs with `--allow-downgrade` only for a central version that no destination received,
and then with `--check-npmjs`.

**VERSR-04.3** `versions.json` is never committed before `version apply` has run on its edit.

A prerelease is no release: nothing here keeps a central version above a published prerelease; `version apply
--check-npmjs` refuses one that npmjs.com already has.
