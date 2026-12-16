---
id: TOPOD-09
tag: STABLE
group: Kinds
name: Shared helper
short: 'A private development package whose code other packages of the workspace import, and that owns no published package.'
---

## Definition

A shared helper is a TOPOD-13 private development package that owns no published package and whose code other packages
of the workspace import.

## Test

`./fhevm-npm-cli path-status <dir>` prints `kind: shared-helper`.
