---
id: PKGFI-07
tag: TODO
group: Code
title: The consumer type is read from folder names
severity: medium
short: check package-json decides PKGFR-02.2 by the folder name test-consumer/cjs or esm, not by consumerTests.
---

## Gap

`consumerPackageType` (`fhevm-npm/base/checks/package-json.ts`) reads the key's folder name. The registered consumers
outside a `test-consumer/` folder (`./fhevm-npm-cli test-consumer --list`: the `[CJS]` Hardhat 2 template, the `[ESM]`
Hardhat 3 template) are outside the check. PKGFR-02.3, NR-54 and the manifest loader's `consumerTests` check catch a
consumer that declares no format of its registration, but one that declares a `require` or `import` key can set the
other `package.json#type` and pass.

## Fix

`rules/package-json/checks/PKGFR-02.2.cel`, reading `consumerTests`, listed in `fhevm-npm/cel/npm-manifest.rules.json`.
Shown failing first with `check cel` on the Hardhat 2 template with `"type": "module"` and
`exports: {".": {"require": "./x.cjs"}}`. `consumerPackageType` and its test leave in the same pair of commits.

Affects PKGFR-02.2.
