---
id: PKGFI-01
tag: TODO
group: Code
title: A wildcard target whose folder is a file passes
severity: high
short: check package-json-paths accepts a file where PKGFR-01.2 needs a folder.
---

## Gap

`missingTarget` (`fhevm-npm/base/checks/package-json-paths.ts`) asks only whether the path before the wildcard exists.
An `exports` target `./package.json/x*` passes, though `./package.json` is a file. Was I-74.

## Fix

The wildcard folder must be a folder. Shown failing first on `exports: { "./x": "./package.json/x*" }` in a copy of
the real tree.

Affects PKGFR-01.2.
