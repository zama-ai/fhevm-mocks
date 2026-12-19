---
kind: howtos
prefix: TOPO
groups:
  Packages: Each how-to adds, removes or declares a package or a file of the workspace.
---

# Topology how-tos

The steps of the topology tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOPOH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                 | Description                                                                 | Howtos | Full text                         |
| --------------------- | --------------------------------------------------------------------------- | ------ | --------------------------------- |
| [Packages](#packages) | Each how-to adds, removes or declares a package or a file of the workspace. | 4      | [packages.md](groups/packages.md) |

## Packages

| ID                                        | How-to                   | Short how-to                                                                                            | Fixes      |
| ----------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------- | ---------- |
| [TOPOH-01](entries/TOPOH-01.md) `[DRAFT]` | Add a member             | When a package must join an installation root, make it a member of that root.                           | TOPOR-03.2 |
| [TOPOH-02](entries/TOPOH-02.md) `[DRAFT]` | Remove a member          | When a package must leave its installation root, undo its membership.                                   | TOPOR-03.2 |
| [TOPOH-03](entries/TOPOH-03.md) `[DRAFT]` | Add a published package  | When a new package must be published, add its dev owner, its payload, its distribution and its version. |            |
| [TOPOH-04](entries/TOPOH-04.md) `[DRAFT]` | Declare a generated file | When a generator writes a new file with a generated banner, declare it in the `generated` of its entry. | TOPOR-01.5 |

<!-- END GENERATED INDEX -->
