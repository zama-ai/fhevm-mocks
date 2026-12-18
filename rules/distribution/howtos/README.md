---
kind: howtos
prefix: DIST
groups:
  Declaration: Each how-to changes what npm-manifest.json declares for distribution, or a publish job.
---

# Distribution how-tos

The steps of the distribution tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DISTH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                             | Howtos | Full text                               |
| --------------------------- | --------------------------------------------------------------------------------------- | ------ | --------------------------------------- |
| [Declaration](#declaration) | Each how-to changes what npm-manifest.json declares for distribution, or a publish job. | 2      | [declaration.md](groups/declaration.md) |

## Declaration

| ID                                        | How-to                                                 | Short how-to                                                                                                                  | Fixes      |
| ----------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [DISTH-01](entries/DISTH-01.md) `[DRAFT]` | Add a field to distribution, consumerTests or previous | Add the field to the schema of npm-manifest.json first, then to its loader, so that both accept the same values (TOPOR-02.5). |            |
| [DISTH-02](entries/DISTH-02.md) `[DRAFT]` | Guard a publish job                                    | Give a job that publishes to npmjs.com or pushes to soldeer.xyz the publish guard (DISTD-15) it needs, before it publishes.   | DISTR-06.1 |

<!-- END GENERATED INDEX -->
