---
kind: howtos
prefix: VEND
groups:
  Copies: Each how-to changes, restores, re-pins or deletes a vendored copy.
---

# Vendoring how-tos

The steps of the vendoring tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VENDH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group             | Description                                                        | Howtos | Full text                     |
| ----------------- | ------------------------------------------------------------------ | ------ | ----------------------------- |
| [Copies](#copies) | Each how-to changes, restores, re-pins or deletes a vendored copy. | 7      | [copies.md](groups/copies.md) |

## Copies

| ID                                        | How-to                                | Short how-to                                                                                                                       | Fixes                              |
| ----------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| [VENDH-01](entries/VENDH-01.md) `[DRAFT]` | Change a local copy                   | When a file of a local copy must change, change its source file and copy it again.                                                 | VENDR-02.1                         |
| [VENDH-02](entries/VENDH-02.md) `[DRAFT]` | Undo an edit of a copy                | When a copy was edited by hand, write it again from its source, and leave its pin and its digest as they are.                      | VENDR-02.1, VENDR-02.2, VENDR-02.3 |
| [VENDH-03](entries/VENDH-03.md) `[DRAFT]` | Move a pin                            | When a pinned copy must follow new upstream code, move its pin, with every copy of its generation pinned from the same repository. | VENDR-01.5, VENDR-02.2             |
| [VENDH-04](entries/VENDH-04.md) `[DRAFT]` | Keep a deployed file at its older tag | When a pin move changes a deployed file that the deployed tree still holds at an older tag, record that tag for the file.          | VENDR-03.2                         |
| [VENDH-05](entries/VENDH-05.md) `[DRAFT]` | Move deployed                         | When the contracts deployed on mainnet changed, move `deployed` to the commit that holds them.                                     | VENDR-03.2                         |
| [VENDH-06](entries/VENDH-06.md) `[DRAFT]` | Re-pin after a Forge change           | When `foundry.version` changed, write the pinned copies again with the new `forge`, and record their new digests.                  | VENDR-02.2                         |
| [VENDH-07](entries/VENDH-07.md) `[DRAFT]` | Delete a copy                         | When the reason of a copy no longer holds (VENDR-01.7), delete the copy and depend on the package that ships its source.           | VENDR-01.7                         |

<!-- END GENERATED INDEX -->
