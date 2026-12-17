---
id: VENDI-03
tag: TODO
group: Code
title: No schema requires a digest
short: digest is optional in the schema; a missing destination folder hides the missing-digest finding.
---

## Gap

`pinnedSource` requires `repository`, `tag`, `commit` and `from`, not `digest`
(`fhevm-npm/schemas/npm-manifest.schema.json:267`). Today TypeScript reports a missing digest, and `check
vendored-origin` returns on a missing destination folder (`base/checks/vendored.ts:349-352`) before it reports one
(`:362`).

## Fix

A mutant manifest without `digest` fails `check json-schemas` first. Then `digest` joins `required` in
`pinnedSource`, with a `$comment` citing VENDR-01.3; the loader keeps it optional (`manifest.ts:155-160`), so `bump
vendored` loads a new pin. The TypeScript "no digest" findings leave with their test (owner, 2026-12-17).

Affects VENDR-01.3.
