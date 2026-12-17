---
id: VENDI-15
tag: TODO
group: Code
title: A writing bump records an altered cache slot
short: A writing bump vendored takes its digest and its copies from one cache slot, so an altered slot is recorded.
---

## Gap

A writing `bump vendored` takes the new digest from the cache slot, then syncs the copies against that same digest
(`base/bump-vendored.ts:97-171`). A slot altered after an earlier read, at the same commit or after a `--check` run, is
recorded as the implied digest.

## Fix

A test that alters a cached slot after an earlier read fails first; then a writing bump reads upstream fresh, or
verifies the slot, before it records a digest.

Affects VENDR-03.3.
