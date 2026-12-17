---
id: VENDI-01
tag: TODO
group: Code
title: Fields a pinned copy must not carry
short: The loader accepts `files` or `rewrites` on a pinned copy, and a rewrite on a file outside `files`.
---

## Gap

The schema's `vendoredElement` and the loader (`fhevm-npm/manifest.ts:244-300`) accept `files` and `rewrites` on a
pinned copy, and a `rewrites` element whose `file` is not in `files`. `path-status` then reports the files of a pinned
folder outside `files` as editable, and `sync vendored` never applies or reports the rewrite.

## Fix

A mutant manifest for each case, failing `check json-schemas` first; then an `if`/`then` block of the schema for the
pinned copy, whose `$comment` cites VENDR-01.1, and a CEL rule for the rewrite outside `files`.

Affects VENDR-01.1.
