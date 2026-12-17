---
id: VENDI-04
tag: TODO
group: Code
title: A vendoredFrom on an entry without a pinned copy
short: No check reads the vendoredFrom of an entry that has no vendored field.
---

## Gap

`check vendored-origin` reads only the entries that have `vendored` (`base/checks/vendored.ts:182-186`). A
`fhevm.vendoredFrom` in the `package.json` of any other entry is never reported.

## Fix

A mutant `package.json` with `fhevm.vendoredFrom` on an entry without `vendored` fails first; then a CEL rule under
VENDR-01.4 reads the `package.json` of every entry.

Affects VENDR-01.4.
