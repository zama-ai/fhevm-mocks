---
id: DEPSI-05
tag: TODO
group: Dependencies
title: Pinned dependency check does not enforce role-alias ownership on current generation
short: DEPSR-03.2 does not check that `<name>-prev<k>` role aliases appear only on the current GENED-02 live generation.
---

## Gap

`DEPSR-03.2.cel` and `validatePinnedDependencies` compare pinned specs verbatim but do not verify that role-named
aliases (`<name>-prev<k>`) are declared only by the current GENED-02 live generation (not shared helpers or previous
generations).

Affects DEPSR-03.
