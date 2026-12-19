---
id: PKGFI-02
tag: TODO
group: Code
title: Some entry points are unread
severity: high
short: check package-json-paths reads no target of bin, package.json#browser or typesVersions, nor an imports string starting with /.
---

## Gap

`collectPackageJsonPathClaims` (`fhevm-npm/base/checks/package-json-paths.ts`) reads `main`, `module`, `types`,
`typings`, `exports`, and the `imports` strings that start with `.`. PKGFD-02 also counts `bin`, `package.json#browser`,
`typesVersions` and an `imports` string starting with `/`: a missing target there passes.

## Fix

Read every PKGFD-02 entry point. Shown failing first on a missing `bin` target, a missing `typesVersions` target, a
missing `package.json#browser` string target and an `imports` value `"/etc/missing"`.

Affects PKGFR-01.1, PKGFR-01.2.
