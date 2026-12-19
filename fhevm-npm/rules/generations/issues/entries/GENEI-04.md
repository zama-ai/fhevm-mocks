---
id: GENEI-04
tag: TODO
group: Code
title: 'check generations does not judge a file: tarball'
severity: high
short: 'A `file:` dependency on a `.tgz` into a family is not judged.'
---

## Gap

In `fhevm-npm/base/checks/generations.ts` `resolveTarget`, a `file:` spec ending in `.tgz` is skipped, so a tarball of the previous payload passes.

## Fix

A test fails first on a `file:` tarball of the previous payload. Then the check reads the package the tarball holds.

Affects GENER-02.1.
