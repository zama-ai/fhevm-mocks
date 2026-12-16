---
id: TOPOI-03
tag: TODO
group: Code
title: Paths the inventory check does not resolve
short: check manifest-coverage does not check tarballs.relPath, the docs.products keys or generator.
---

## Gap

`check manifest-coverage` resolves `inventory.exclude[]`, `publishedRelPath` and `vendored[]`, but not
`tarballs.relPath`, the `docs.products` keys or `docs.products.*.generator`. A path of these fields can resolve outside
its root and pass.

## Fix

Add a test for each field with a path outside the root, failing first, then resolve the field.

Affects TOPOR-01.3.
