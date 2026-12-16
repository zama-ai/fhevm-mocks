---
id: TOPOR-04
tag: GAP
group: Packages
short: 'A `dev`, `shared-helper` or `internal-consumer` package is named `…-dev`, sets `"private": true` and `"version": "0.0.0"`; a `published` name never ends in `-dev`.'
params:
  - 'root (dir, default .): The TOPOD-01 workspace root.'
issues:
  - TOPOI-10
---

## Rule

Terms: TOPOD-03 workspace manifest, TOPOD-13 private development package, TOPOD-06 published package.

Scope: the `package.json` of each private development package (TOPOR-04.1 to TOPOR-04.3) and of each published package
(TOPOR-04.4): the entries of kind `dev`, `shared-helper` or `internal-consumer`, and of kind `published`, as
`./fhevm-npm-cli list-packages --root {param:root}` lists them with their kind.

**TOPOR-04.1** Its `name` ends in `-dev`.

**TOPOR-04.2** It sets `"private": true`.

**TOPOR-04.3** It sets `"version": "0.0.0"`.

**TOPOR-04.4** The `name` of a `published` package does not end in `-dev`.

## Check

Script: `./fhevm-npm-cli check --rule TOPOR-04 --root {param:root}`, run from the validator's repository. Each line is
one finding, under the sub-rule ID it starts with. Exit 0: TOPOR-04 holds. Exit 1: findings. Exit 2: not decided.

Agent: until that command exists, run `rules/topology/checks/TOPOR-04.check.sh {param:root}`, which prints the same
lines and exits the same way. Report each finding once, under its sub-rule ID.
