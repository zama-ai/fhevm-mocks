---
id: TOPOR-04
tag: GAP
group: Packages
short: 'A private development package is named `…-dev`, sets `"private": true` and `"version": "0.0.0"`; a published package''s name never ends in `-dev`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-17
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-13 private development package, TOPOD-06 published package.

Scope: the `package.json` of each private development package (TOPOR-04.1 to TOPOR-04.3) and of each published package
(TOPOR-04.4), among the entries of the workspace manifest, as `./fhevm-npm-cli list-packages --root {param:root}`
lists them with their kind.

**TOPOR-04.1** Its `name` ends in `-dev`.

**TOPOR-04.2** It sets `"private": true`.

**TOPOR-04.3** It sets `"version": "0.0.0"`.

**TOPOR-04.4** The `name` of a published package does not end in `-dev`.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-04 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: no finding on TOPOR-04.1 to TOPOR-04.4 as the check reads
them; that the `name` of a `package.json` equals the `name` of its manifest entry has no sub-rule yet (TOPOI-17).
Exit 1: findings. Exit 2: not decided.
