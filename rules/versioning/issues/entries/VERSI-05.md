---
id: VERSI-05
tag: TODO
group: Code
title: The generated version files are listed in code
short: The generated version files are a list in code, not `generated` elements with a `versionPattern`.
---

## Gap

VERSR-02.3 defines a generated version file as a `generated` element of the package with a `versionPattern`, which no
manifest entry has yet. `version check` and `version apply` read `GENERATED_VERSION_FILES`
(`fhevm-npm/base/version-check.ts:118`) instead, today the one file `src/StdFhevmVersion.sol` of
`./foundry/forge-fhevm-std/pkg`; a generated file outside that list is not checked.

## Fix

A test with a `generated` element that has a `versionPattern` and is missing from the list fails first. Then the
schema of `npm-manifest.json` takes `versionPattern` on a `generated` element, the manifest declares the version file of
`./foundry/forge-fhevm-std/pkg` with it, and `version check` and `version apply` read the manifest instead of the
list, which goes.

Affects VERSR-02.3.
