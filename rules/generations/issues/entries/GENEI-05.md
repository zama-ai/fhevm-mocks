---
id: GENEI-05
tag: TODO
group: Code
title: 'check generations reads only test:upgrade'
short: 'A `test:upgrade:<name>` script on the previous dev package passes.'
---

## Gap

`fhevm-npm/base/checks/generations.ts` `hasUpgradeSuite` reads the script `test:upgrade` only, so a `test:upgrade:fast` left on the previous dev package passes.

## Fix

A test fails first on that script. Then `rules/generations/checks/GENER-02.5.cel` refuses every script of the previous dev package whose name is `test:upgrade` or starts with `test:upgrade:`, and the TypeScript check it replaces leaves in the same commit pair.

Affects GENER-02.5.
