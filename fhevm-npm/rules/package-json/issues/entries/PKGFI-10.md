---
id: PKGFI-10
tag: TODO
group: Code
title: No command prints the declared module formats
severity: low
short: No command prints a key's declared module formats, packages.<key>.type or packages.<key>.browser.
---

## Gap

PKGFD-03's Test answers only for a key whose `packages.<key>.type` differs (an `NR-10` line). For the other keys, and
for `packages.<key>.browser`, an agent must read the manifest.

## Fix

`./fhevm-npm-cli list-packages --formats`: each key with its PKGFD-03 declared module formats, its
`packages.<key>.type` and its `packages.<key>.browser`. Shown failing first as an unknown option.

Affects PKGFR-02.5.
