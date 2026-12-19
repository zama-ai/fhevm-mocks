---
id: PKGFI-05
tag: TODO
group: Code
title: No CEL rule reads the type value
severity: medium
short: Only the loader reads the value of package.json#type; no rule-level check decides PKGFR-02.1.
---

## Gap

`check package-json` reports an absent `type`; a wrong value never reaches it, since the loader refuses it first
(PKGFI-04). `check cel` reads the files raw, past the loader, but no CEL rule reads `type`: on `"type": "esm"` it exits 0.

## Fix

`rules/package-json/checks/PKGFR-02.1.cel`, listed in `fhevm-npm/cel/npm-manifest.rules.json`, shown failing first
with `check cel` on `"type": "esm"` and on an absent `type`. The TypeScript of the absent case leaves in the same pair
of commits.

Affects PKGFR-02.1.
