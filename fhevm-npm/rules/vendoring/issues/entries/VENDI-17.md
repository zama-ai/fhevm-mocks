---
id: VENDI-17
tag: TODO
group: Code
title: No tested recipe adds or deletes a vendored copy
severity: medium
short: Nothing tests how a copy is added or deleted, and the loader and the schema disagree on a new pin's `source.digest`.
---

## Gap

No test adds a copy from scratch. A new VENDD-03 pinned copy is declared without `source.digest`, which the loader
accepts so that `bump vendored` can load it (`manifest.ts`, `pinnedSourceSchema`), and which the schema rejects
(`pinnedSource.required`, VENDR-01.3). Between the declaration and the bump, `check json-schemas` fails. A new VENDD-02
local copy needs `files`, the copy owner's `check:vendored-origin` script (VENDR-01.6) and `sync vendored --local`;
nothing checks that order. Deleting the last copy of an entry must also drop the `vendored` key (the schema's
`minItems: 1`) and, for its copy owner, `check:vendored-origin` (VENDR-01.6); no test deletes a copy either.

## Fix

A test adds, then deletes, each kind of copy to a workspace, step by step, and runs `check --rule VENDR-01` and `VENDR-02` after
each; it fails first where a step leaves the workspace broken. Then the recipe goes in the README, as tested.

Affects VENDR-01.3, VENDR-01.6.
