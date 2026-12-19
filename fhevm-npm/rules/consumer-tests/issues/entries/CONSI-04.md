---
id: CONSI-04
tag: TODO
group: Code
title: test-consumer skips name resolution and declaration probe for bare main paths without ./
short: A payload whose `main` is a bare path (`index.js` without `./`) is treated as having no root entry point and skipped.
---

## Gap

`declaredEntryPoints` filters to paths starting with `./`, so a payload with a valid bare `main` path (such as
`"index.js"`) and no other `./`-prefixed entry is treated as having no root entry point and skips both name resolution
and the declaration probe.

## Fix

A test fails first on a payload with `"main": "index.js"`. Then normalize bare relative entry-point paths in
`fhevm-npm/base/publish-check.ts` and `fhevm-npm/base/test-consumer.ts`.

Affects CONSR-03.1, CONSR-03.2.
