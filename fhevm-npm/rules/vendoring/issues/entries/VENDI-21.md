---
id: VENDI-21
tag: TODO
group: Code
title: bump vendored compares repositories with case
short: '`bump vendored` takes two pins whose repositories differ only in ASCII case for two repositories, against VENDD-06.'
---

## Gap

VENDD-06 compares GitHub repositories without ASCII case, and VENDR-01.5's CEL check does (`lowerAscii()`).
`normalizeRepository` in `base/bump-vendored.ts` strips a trailing `/` and `.git` and keeps the case, so `bump
vendored` and `--repository` count `Zama-ai/fhevm` and `zama-ai/fhevm` as two repositories: the bump asks for
`--repository`, moves one, and VENDR-01.5 then fails. VENDR-03.4 reads the tags of one repository twice. Today's data
is all lower case.

## Fix

A test with two pins that differ only in case fails first; then `normalizeRepository` folds ASCII case.

Affects VENDR-02.
