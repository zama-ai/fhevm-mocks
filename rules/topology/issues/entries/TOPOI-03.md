---
id: TOPOI-03
tag: TODO
group: Code
title: Paths the inventory check does not resolve
short: check manifest-coverage does not check the docs.products keys or generator.
---

## Gap

`check manifest-coverage` resolves `inventory.exclude[]`, `publishedRelPath`, `tarballs.relPath` and `vendored[]`, but
not the `docs.products` keys or `docs.products.*.generator`. The loader in `fhevm-npm/manifest.ts` has no `docs` field
on this branch, so these paths are not read at all.

## Fix

When the loader reads `docs.products`, add a test for each field with a path outside the root, failing first, then
resolve the field.

Affects TOPOR-01.3.
