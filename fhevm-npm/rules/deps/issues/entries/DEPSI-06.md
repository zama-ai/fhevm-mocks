---
id: DEPSI-06
tag: TODO
group: Dependencies
title: Root pin check does not require shared deps at root or check cluster roots
severity: high
short: DEPSR-04.1 (`validatePrivateRootPins`) skips cluster roots and does not fail if a shared pin is deleted from the TOPOD-01 workspace root's `package.json`.
---

## Gap

Deleting a shared dependency from the TOPOD-01 workspace root's `package.json` silences the root-pin comparison, and
`validatePrivateRootPins` skips `workspace-root` entries so a cluster root declaring a divergent spec passes.

Affects DEPSR-04.
