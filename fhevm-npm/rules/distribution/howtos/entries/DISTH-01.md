---
id: DISTH-01
tag: DRAFT
group: Declaration
title: Add a field to distribution, consumerTests or previous
short: Add the field to the schema of npm-manifest.json first, then to its loader, so that both accept the same values (TOPOR-02.5).
---

1. Add the field to `fhevm-npm/schemas/npm-manifest.schema.json`, under the block of its parent.
2. Add the same field, with the same accepted values, to the loader, `fhevm-npm/manifest.ts`.
