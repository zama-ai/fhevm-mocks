---
id: PKGFI-06
tag: TODO
group: Code
title: An absent consumer type reads as a wrong one
short: For a consumer package, check package-json prints the same message for an absent type and a wrong one.
---

## Gap

`validatePackageJson` (`fhevm-npm/base/checks/package-json.ts`) prints `<CJS|ESM> consumer package must define
"type": "<type>"` for a `test-consumer/cjs` or `test-consumer/esm` key whether `type` is absent or wrong, so the line
does not say whether PKGFR-02.1 or PKGFR-02.2 breaks.

## Fix

Two messages; `check --rule PKGFR-02` reports an absent `type` under .1 as well. Shown failing first on a
`test-consumer/cjs` mutant without `type`.

Affects PKGFR-02.1, PKGFR-02.2.
