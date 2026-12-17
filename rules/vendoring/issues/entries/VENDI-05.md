---
id: VENDI-05
tag: TODO
group: Code
title: The local source is hard-coded, and a disagreement throws
short: Local copies that disagree on their source throw; the source is read as ./common-vendored/src.
---

## Gap

Two local copies with different `source` throw instead of a finding (`base/checks/vendored.ts:499-503`). The local
source is hard-coded as `./common-vendored/src` (`base/checks/vendored.ts:504`; `base/sync-vendored.ts:96-99`): a
missing source folder throws in `sync vendored` and is a finding in `check vendored-origin`. `sync vendored` throws
when the manifest has no local copy (`base/sync-vendored.ts:127-129`).

## Fix

A mutant manifest for each case fails first: a finding under VENDR-01.2, the source read from the manifest, no
error when there is no local copy.

Affects VENDR-01.2, VENDR-02.1.
