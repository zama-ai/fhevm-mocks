---
kind: howtos
prefix: DEPS
groups:
  Dependencies: CLI steps for dependency synchronization.
---

# Dependencies how-tos

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPSH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                         | Description                               | Howtos | Full text                                 |
| ----------------------------- | ----------------------------------------- | ------ | ----------------------------------------- |
| [Dependencies](#dependencies) | CLI steps for dependency synchronization. | 1      | [dependencies.md](groups/dependencies.md) |

## Dependencies

| ID                                        | How-to                   | Short how-to                                                                                                                | Fixes      |
| ----------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [DEPSH-01](entries/DEPSH-01.md) `[DRAFT]` | Sync pinned dependencies | To raise `npm-manifest.json#dependencies.pinned` and align manifests when a lockfile resolved a newer version (DEPSR-03.2). | DEPSR-03.2 |

<!-- END GENERATED INDEX -->
