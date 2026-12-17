---
id: VENDI-02
tag: TODO
group: Code
title: Two copies of an entry that share a file
short: The loader rejects only identical copies, not two copies that write one file.
---

## Gap

The loader rejects two identical elements of `vendored` only (`fhevm-npm/manifest.ts:340-345`). Two local copies that
list one file at one `relPath`, or a copy at or below a pinned copy's `relPath`, load without a finding.

## Fix

A mutant manifest for each case, failing `check cel` first; then a CEL rule under VENDR-01.1. Two entries whose copies
write one file stay a gap of the plan, not of this issue.

Affects VENDR-01.1.
