---
id: DEPSI-08
tag: TODO
group: Dependencies
title: Published floor check does not verify that used exact root pins are declared
severity: high
short: DEPSR-04.3 (`DEPSR-04.3.cel`) checks declared `dependencies`/`peerDependencies` floors only, not whether a published package declares every exact root pin its sources import.
---

## Gap

Removing an imported exact root pin from a TOPOD-06 published package's `peerDependencies` passes `DEPSR-04.3.cel`
because `DEPSR-04.3.cel` only inspects declared entries.

Affects DEPSR-04.
