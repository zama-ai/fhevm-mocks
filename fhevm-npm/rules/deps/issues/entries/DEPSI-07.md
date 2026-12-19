---
id: DEPSI-07
tag: TODO
group: Dependencies
title: Shared helper script-only use of an exact root pin conflicts on placement
severity: medium
short: DEPSR-04.1 (`validatePrivateRootPins`) asks a shared helper for `dependencies` even when only a script uses an exact root pin, conflicting with `DEPSR-02.1` (`devDependencies`).
---

## Gap

`validatePrivateRootPins` in `fhevm-npm/base/checks/dependencies.ts` merges script uses into `importsByPackage` and
requires `dependencies` on a TOPOD-09 shared helper, whereas `validateScriptDependencyDeclarations` (`DEPSR-02.1`)
requires `devDependencies` for script-only tools.

Affects DEPSR-04.
