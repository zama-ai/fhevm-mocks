---
id: VENDI-01
tag: TODO
group: Code
title: A rewrite on a file outside files
short: No check reports a rewrite whose file is not in files.
---

## Gap

A `rewrites` element whose `file` is not in `files` loads without a finding: `sync vendored` never applies it and
never reports it. The schema decides the rest of VENDR-01.1's first sentence since `74543f4e`.

## Fix

A mutant manifest fails `check cel` first; then a CEL rule under VENDR-01.1.

Affects VENDR-01.1.
