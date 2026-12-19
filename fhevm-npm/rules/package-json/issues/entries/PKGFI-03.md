---
id: PKGFI-03
tag: TODO
group: Code
title: No check decides the form of a target
severity: medium
short: No command decides PKGFR-01.3, and check package-json-paths reads a question mark as a wildcard.
---

## Gap

`check package-json-paths` only asks whether a target exists. `"../package.json"`, `"/etc/hosts"`, `"src/a.js"`, `""`
or the folder `"./src"` as an exact `exports` target pass when the path exists, and `?` is read as a wildcard
(`target.search(/[?*]/)`), though PKGFD-02 makes only `*` one.

## Fix

`check --rule PKGFR-01` decides .3, and `?` is exact. Shown failing first on `"../package.json"`, `"/etc/hosts"`,
`"src/a.js"`, `"./src"` and `""` as an exact `exports` target, `"./src/missing?.js"`, and the `imports` values
`".missing"` and `"../outside.js"`.

Affects PKGFR-01.3.
