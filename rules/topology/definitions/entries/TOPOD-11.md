---
id: TOPOD-11
tag: STABLE
group: Kinds
name: Standalone project
short: 'An entry of the workspace manifest that installs on its own, with its own lockfile, and is no installation root.'
---

## Definition

A standalone project is an entry of the TOPOD-03 workspace manifest with its own `package-lock.json` and its own
install. It is no TOPOD-04 installation root.

## Test

`./fhevm-npm-cli path-status <dir>` prints `kind: standalone`.
