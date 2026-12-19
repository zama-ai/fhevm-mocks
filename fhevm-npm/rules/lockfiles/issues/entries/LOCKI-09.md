---
id: LOCKI-09
tag: TODO
group: Code
title: 'A file: node passes whatever package its folder holds'
severity: critical
short: 'check consumer-lockfiles accepts a file: node whose folder holds any published package, whatever its name.'
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:280-281` resolve a `file:` node to the published package of its folder and never compare that package's `name` with the node's package: `@fhevm/forge` resolved to the host contracts' folder passes.

## Fix

A test fails first on that mutant of a copy of the real tree. Then the node's LOCKD-03 package must equal the `name` of
the package in its folder.

Affects LOCKR-03.1.
