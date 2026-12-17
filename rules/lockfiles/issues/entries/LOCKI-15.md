---
id: LOCKI-15
tag: TODO
group: Code
title: Nothing decides LOCKR-04.2
short: check installed-optionals compares the optional nodes only; a required node missing from the tree passes.
---

## Gap

`fhevm-npm/base/checks/installed-optionals.ts:53-91` read only the nodes marked `optional` or `devOptional`. On 2026-12-17, LOCKR-04.2 failed on three `dev` nodes of `hardhat/v2` and `hardhat/v3` (the trees installed before the lockfiles changed) while the check exited 0.

## Fix

A test fails first on a required node deleted from an installed copy. Then the check reads every node that fits the
platform, under a new name, with `check installed-optionals` kept as an alias until no caller remains; when a
`--package-lock-only` writer ran after the last install, its message names `npm ci` in the lockfile's folder.

Affects LOCKR-04.2.
