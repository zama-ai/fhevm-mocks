---
id: LOCKI-11
tag: TODO
group: Code
title: peerDependencies and optionalDependencies are not read
severity: high
short: 'check consumer-lockfiles reads the file: dependencies of dependencies and devDependencies only.'
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:301` reads `dependencies` and `devDependencies` only; a `file:` link in `peerDependencies` or `optionalDependencies`, which `test-consumer` installs, is never checked. Part (2) of I-114 of the shared issues book.

## Fix

Tests fail first with the plugin's `file:` link moved to `peerDependencies`, then to `optionalDependencies`, in a copy
of the real tree. Then both fields are read.

Affects LOCKR-03.2.
