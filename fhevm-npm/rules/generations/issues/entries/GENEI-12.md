---
id: GENEI-12
tag: TODO
group: Code
title: The generation checks still handle a family with no previous generation
severity: low
short: Branches for a missing previous are dead now that the schema requires it.
---

## Gap

The schema of `npm-manifest.json` requires `previous` (GENER-01.1), yet the manifest loader accepts a family without
it (`fhevm-npm/manifest.ts`, `previous` is optional), and `fhevm-npm/base/checks/generations.ts` keeps a branch for
each family whose `previous` is missing.

## Fix

A test fails first on the loader with a family that has no `previous`. Then make `previous` required in the loader
and in the type of a family, and remove each `previous === undefined` branch.

Affects GENER-01.1.
