---
id: PKGFI-04
tag: TODO
group: Code
title: The loader refuses a package.json with no rule ID
severity: medium
short: A listed package.json the loader refuses stops every command that loads it, exit 2, and the message names no sub-rule.
---

## Gap

`packageJsonSchema` (`fhevm-npm/base/npm.ts`) refuses a `type` other than `commonjs` or `module`, an empty or
non-string `main`, `module`, `types` or `typings`, and a non-string `engines.node`. Every command that loads the listed
files then prints only `Invalid package.json <file>: … → at <field>` and exits 2, with no rule ID: `check --rule`
reports the rule as not decided.

## Fix

The refusal names the sub-rule that owns its field: PKGFR-02.1 for `type`, PKGFR-01.3 for `main`, `module`, `types`
and `typings`, PKGFR-05.1 for `engines.node`. Shown failing first on `"types": ""`, `"type": "esm"` and
`"engines": {"node": 22}`.

Affects PKGFR-01.3, PKGFR-02.1, PKGFR-05.1.
