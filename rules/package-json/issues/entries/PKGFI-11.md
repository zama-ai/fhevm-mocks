---
id: PKGFI-11
tag: TODO
group: Code
title: A kind may have no pair
short: The schema lets npm-manifest.json#packageJson leave out a kind, which turns PKGFR-03 off for it.
---

## Gap

`properties/packageJson` of `fhevm-npm/schemas/npm-manifest.schema.json` names no `required` kind, and
`validatePackageJson` skips a kind with no pair: removing `packageJson.published` gives no finding.

## Fix

`properties/packageJson` gets `required` with every kind the schema allows and a `$comment` citing PKGFR-03.3. Shown
failing first with `./fhevm-npm-cli check json-schemas` on a manifest without `packageJson.published`.

Affects PKGFR-03.3.
