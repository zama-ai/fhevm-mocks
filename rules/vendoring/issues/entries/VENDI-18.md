---
id: VENDI-18
tag: TODO
group: Code
title: VENDR-02 and VENDR-03 hold on a pinned copy with no recorded digest
short: '`check --rule VENDR-02` and `VENDR-03` exit 0 on a pinned copy without `source.digest`, though VENDR-02.2 and VENDR-03.3 are not decided there.'
---

## Gap

A pinned copy without `source.digest` breaks VENDR-01.3. VENDR-02.2 and VENDR-03.3 compare a digest with the
recorded digest, so neither can be decided on that copy. `check --rule VENDR-02` still exits 0: `sync vendored` and
`check vendored-origin` return without a finding when the digest is missing (`base/sync-vendored.ts`,
`base/checks/vendored.ts`, "A missing digest is the schema's finding"); `check --rule VENDR-03` too
(`base/bump-vendored.ts`, `contentDecision`).

## Fix

A test on a pinned copy without `source.digest` fails first; then `check --rule VENDR-02` and `VENDR-03` exit 2 and name the
copy: VENDR-02.2 and VENDR-03.3 are not decided until VENDR-01.3 holds.

Affects VENDR-02.2, VENDR-03.3.
