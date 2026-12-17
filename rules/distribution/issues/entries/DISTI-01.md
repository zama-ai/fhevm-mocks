---
id: DISTI-01
tag: TODO
group: Code
title: previous is a path, not an object
short: generations.<family>.previous is a string; DISTR-01.7 needs { path, origin }.
---

## Gap

`generations.<family>.previous` in `npm-manifest.json` is a path string. The schema has no `origin`, so nothing records
where the copy comes from (DISTD-14), and no check can decide DISTR-01.7.

## Fix

Change `previous` to `{ path, origin }` in the schema, with a mutant per field failing first, then in the loader
(`fhevm-npm/manifest.ts`) and in every reader of `previous` (`grep -rn previous fhevm-npm Makefile`). Then the same on
`release/0.13.x`, with `origin: null`.

Affects DISTR-01.7.
