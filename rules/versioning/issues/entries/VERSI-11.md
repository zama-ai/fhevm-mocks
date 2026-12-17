---
id: VERSI-11
tag: TODO
group: Code
title: check --rule VERSR-01 hides a missing key behind an undecided CEL rule
short: check --rule VERSR-01 exits 2 with no VERSR-01.2 line when a published package has no key in versions.json.
---

## Gap

VERSR-01.2 says `versions.json#packages` has one key per published package. When a published package has none,
the CEL rule of VERSR-01.4 is not decided (it reads the missing central version), and `check-rule.ts`
(`fhevm-npm/commands/check-rule.ts`) runs the CEL rules and the TypeScript checks in one `try`: the TypeScript
findings, the VERSR-01.2 line included, are dropped, and the command exits 2. VERSR-01's own recipe to add a
published package passes through that state.

## Fix

A test with a published package and no key fails first: it expects the VERSR-01.2 line and exit 1. Then
`check --rule` keeps the TypeScript findings of a rule whose CEL part is not decided.

Affects VERSR-01.
