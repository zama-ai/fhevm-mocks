---
id: GENEI-12
tag: TODO
group: Code
title: The generation checks still handle a family with no previous generation
short: Branches for a missing previous are dead now that the schema requires it.
---

## Gap

The schema of `npm-manifest.json` requires `previous` (GENER-01.1), yet `fhevm-npm/base/checks/generations.ts` keeps a
branch for each family whose `previous` is missing.

## Fix

Make `previous` required in the type of a family, and remove each `previous === undefined` branch.

Affects GENER-01.1.
