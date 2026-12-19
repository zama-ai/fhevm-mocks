---
id: PKGFI-08
tag: TODO
group: Code
title: No check reads the format Node loads a target in
severity: high
short: No command decides PKGFR-02.4; the declared module formats are read from the fields only.
---

## Gap

`consumerModuleKinds` (`fhevm-npm/base/module-kind.ts`) reads the fields, never the extension of a target or the
`type` of its nearest `package.json`. `{"type":"module","main":"./index.cjs"}`,
`{"type":"commonjs","exports":{".":"./index.mjs"}}` and `{"type":"commonjs","main":"./index.mjs"}` pass every check.
Was I-76.

## Fix

A post-build check that `check --rule PKGFR-02` runs, shown failing first on the three cases above.

Affects PKGFR-02.4.
