---
kind: howtos
prefix: PAYL
groups:
  Payload contents: Tasks for maintaining payload whitelists and packing/checking tarballs.
---

# Payload contents how-tos

The steps of the payload contents tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PAYLH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                                 | Description                                                             | Howtos | Full text                                         |
| ------------------------------------- | ----------------------------------------------------------------------- | ------ | ------------------------------------------------- |
| [Payload contents](#payload-contents) | Tasks for maintaining payload whitelists and packing/checking tarballs. | 2      | [payload-contents.md](groups/payload-contents.md) |

## Payload contents

| ID                                        | How-to                           | Short how-to                                                                                                                             | Fixes                  |
| ----------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| [PAYLH-01](entries/PAYLH-01.md) `[DRAFT]` | Update a payload files whitelist | To add `files`, include `LICENSE` and `README.md`, or exclude a deliberately unpublished payload file with `!` (PAYLR-01.1, PAYLR-01.3). | PAYLR-01.1, PAYLR-01.3 |
| [PAYLH-02](entries/PAYLH-02.md) `[DRAFT]` | Pack a payload tarball           | To render `file:` links and build a payload's `.tgz` archive with `publish pack` (PAYLR-04.1).                                           | PAYLR-04.1             |

<!-- END GENERATED INDEX -->
