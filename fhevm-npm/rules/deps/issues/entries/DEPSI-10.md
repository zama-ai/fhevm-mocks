---
id: DEPSI-10
tag: TODO
group: Dependencies
title: Sibling range check does not bound standalone consumers inside published peer ranges
severity: high
short: DEPSR-05.2 (`validateSiblingRanges`) compares TOPOD-13 private development packages only and does not check TOPOD-11 standalone consumers against published peer ranges.
---

## Gap

`validateSiblingRanges` in `fhevm-npm/base/checks/dependencies.ts` checks `dev`, `shared-helper`, and
`internal-consumer` packages only; a TOPOD-11 standalone consumer declaring a version outside the published payload's
`peerDependencies` range passes.

Affects DEPSR-05.
