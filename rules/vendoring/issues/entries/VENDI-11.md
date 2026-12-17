---
id: VENDI-11
tag: TODO
group: Code
title: forge fmt at any version
short: sync vendored and bump vendored format with whatever forge is on PATH.
---

## Gap

`sync vendored` and `bump vendored` format with the `forge` on `PATH` (`base/sync-vendored.ts:671-673`), not the one
at `foundry.version`. Another version can change the expected content.

## Fix

Phase 4: a test with a `forge` of another version fails first; then `check --rule VENDR-03` exits 2, not decided,
when `forge` is not at `foundry.version`. `sync vendored` and `bump vendored` keep their exit codes.

Affects VENDR-03.2, VENDR-03.3.
