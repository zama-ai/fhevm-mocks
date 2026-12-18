---
kind: howtos
prefix: LOCK
groups:
  Lockfiles: Each how-to adds, removes, regenerates or edits a lockfile, or installs a tree again.
---

# Lockfiles how-tos

The steps of the lockfiles tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LOCKH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                   | Description                                                                           | Howtos | Full text                           |
| ----------------------- | ------------------------------------------------------------------------------------- | ------ | ----------------------------------- |
| [Lockfiles](#lockfiles) | Each how-to adds, removes, regenerates or edits a lockfile, or installs a tree again. | 9      | [lockfiles.md](groups/lockfiles.md) |

## Lockfiles

| ID                                          | How-to                                                              | Short how-to                                                                                                                     | Fixes                  |
| ------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| [LOCKH-01](entries/LOCKH-01.md) `[DRAFT]`   | Add a missing lockfile                                              | When an installation root, a standalone project or a registered consumer has no committed lockfile, create it.                   | LOCKR-01.1             |
| [LOCKH-02](entries/LOCKH-02.md) `[DRAFT]`   | Remove a lockfile that no entry needs                               | When an entry that needs no lockfile has one directly in its folder, delete it.                                                  | LOCKR-01.2             |
| [LOCKH-03](entries/LOCKH-03.md) `[DRAFT]`   | Undo a consumer lockfile that another writer changed                | When a consumer lockfile was written by npm install or by hand outside the allowed fixes, restore it, then regenerate it.        | LOCKR-01.3             |
| [LOCKH-04](entries/LOCKH-04.md) `[DRAFT]`   | Regenerate a lockfile with an extraneous node or no packages object | When a committed lockfile holds an extraneous node, or is not JSON with a packages object, build it again from its package.json. | LOCKR-02.1, LOCKR-02.3 |
| [LOCKH-05](entries/LOCKH-05.md) `[DRAFT]`   | Point a downloaded node at npmjs.com                                | When the resolved of a downloaded node names another host than registry.npmjs.org, rewrite its host by hand.                     | LOCKR-02.2             |
| [LOCKH-06](entries/LOCKH-06.md) `[DRAFT]`   | Regenerate a consumer lockfile                                      | When a node of a consumer lockfile resolves a published package to the wrong folder, rebuild that lockfile.                      | LOCKR-03.1, LOCKR-03.2 |
| [LOCKH-07](entries/LOCKH-07.md) `[DRAFT]`   | Install the tree of a lockfile again                                | When a node that fits this platform has no package.json on disk, install the tree of its lockfile again.                         | LOCKR-04.1, LOCKR-04.2 |
| [LOCKH-08](entries/LOCKH-08.md) `[RETIRED]` | Rebuild every installed tree                                        | No longer used.                                                                                                                  |                        |
| [LOCKH-09](entries/LOCKH-09.md) `[DRAFT]`   | Relock a version that safe-chain refuses                            | When safe-chain refuses a locked version, report a malware one now; relock a too young one in an installation root, or wait.     | LOCKR-05.1             |

<!-- END GENERATED INDEX -->
