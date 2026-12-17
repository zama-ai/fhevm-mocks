---
id: PKGFI-09
tag: TODO
group: Code
title: The schema accepts browser true
short: The workspace manifest schema allows packages.<key>.browser true, which PKGFR-02.5 forbids.
---

## Gap

`$defs/package/properties/browser` of `fhevm-npm/schemas/npm-manifest.schema.json` is a boolean. No check reads its
value.

## Fix

`const: false` with a `$comment` citing PKGFR-02.5, shown failing first with `./fhevm-npm-cli check json-schemas` on a
`true`.

Affects PKGFR-02.5.
