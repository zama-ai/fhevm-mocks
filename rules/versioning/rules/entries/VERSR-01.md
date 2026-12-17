---
id: VERSR-01
tag: HOLD
group: Versioning
short: "`versions.json` gives each published package one canonical SemVer central version, in manifest order, on its generation's line."
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-06 published package, VERSD-01 central version, VERSD-04 release, VERSD-05
branch release line, D-02 protocol generation, ND-02 live generation.

Scope: the published packages, as `./fhevm-npm-cli list-packages --root {param:root}` lists them, and the keys of
`{param:root}/versions.json#packages`.

**VERSR-01.1** Each central version is canonical SemVer: `x.y.z` or `x.y.z-pre`, with no leading zero in a numeric
identifier, the prerelease included, and no build metadata.

**VERSR-01.2** `versions.json#packages` has one key per published package, its manifest key, and no other key.

**VERSR-01.3** Its keys follow the order of the manifest's `packages`.

**VERSR-01.4** The central version of a package inside the folder of a live generation starts with that generation's
`X.Y`, as the D-02 table gives it, followed by `.`; any other starts with the branch release line followed by `.`. A
generation that will never be released, or an absent branch release line, gives nothing to check. Exempt: a package with
no release whose central version is `0.0.0`.

To add a payload: add its key to `versions.json` at its manifest place, then run `./fhevm-npm-cli version apply`.

## Check

Script: `./fhevm-npm-cli check --rule VERSR-01 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: VERSR-01 holds. Exit 1: findings, schema pattern errors under
VERSR-01.1. Exit 2: not decided: no readable `versions.json`, or a package at `0.0.0` off its line and the tags not
fetched (a shallow clone, or no `v*` tag). Level: the schema for .1; TypeScript for .2 and .3; CEL for .4, and
TypeScript (git) for its `0.0.0` exemption.
