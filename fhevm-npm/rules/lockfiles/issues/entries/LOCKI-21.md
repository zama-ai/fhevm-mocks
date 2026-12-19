---
id: LOCKI-21
tag: TODO
group: Code
title: Nothing decides LOCKR-02.4
severity: medium
short: a lockfile updated with --registry, then fixed by hand, looks like one updated through the .npmrc registry.
---

## Gap

`check --rule LOCKR-02` reads the host of each `resolved`, not how the lockfile was updated. A lockfile updated with
`--registry`, then fixed as LOCKR-02.2 asks, passes every check.

## Fix

The owner chooses the checker: a prompt file for LOCKR-02.4, or the command of LOCKI-20, which would refuse
`--registry`.

Affects LOCKR-02.4.
