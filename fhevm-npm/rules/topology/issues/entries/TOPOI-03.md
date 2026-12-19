---
id: TOPOI-03
tag: TODO
group: Code
title: Paths the inventory check does not resolve
severity: medium
short: check manifest-coverage does not check the docs.products keys or generator.
---

## Gap

`check manifest-coverage` resolves `inventory.exclude[]`, `publishedRelPath`, `tarballs.relPath` and `vendored[]`, but
not the `docs.products` keys or `docs.products.*.generator`. The `docs` field comes with PR #298 (NR-115, `check
gitbook-sync`), not yet merged into `release/0.14.x`: until then the loader in `fhevm-npm/manifest.ts` has no `docs`
field, and these paths are not read at all.

## Fix

Once PR #298 is merged, rebase on `release/0.14.x`, add a test for each field with a path outside the root, failing
first, then resolve the field.

Affects TOPOR-01.3, TOPOR-02.
