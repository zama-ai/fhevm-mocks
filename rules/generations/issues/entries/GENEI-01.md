---
id: GENEI-01
tag: TODO
group: Code
title: check generations lets a previous generation nested in the current one pass
short: The loader accepts a `previous.path` below the `current` folder.
---

## Gap

The loader of `npm-manifest.json` checks that `current` and `previous.path` differ and lie below the family folder, not that each is its own folder: `./host-contracts-cleartext/v14/old` as `previous.path` passes.

## Fix

A test fails first on that manifest. Then the loader refuses a generation folder at or below the other one.

Affects GENER-01.2.
