---
kind: howtos
prefix: VERS
groups:
  Versions: Each how-to changes or restores a version that the versioning rules govern.
---

# Versioning how-tos

The steps of the versioning tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VERSH-`.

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
| [Versions](#versions) | Each how-to changes or restores a version that the versioning rules govern. | 6      | [versions.md](groups/versions.md) |

## Versions

| ID                                        | How-to                              | Short how-to                                                                                                                               | Fixes                                                                  |
| ----------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| [VERSH-01](entries/VERSH-01.md) `[DRAFT]` | Change a version                    | When a published package needs a new version, change its central version and every derived version with it.                                | VERSR-01.1, VERSR-01.4, VERSR-02.1, VERSR-02.2, VERSR-02.5, VERSR-04.1 |
| [VERSH-02](entries/VERSH-02.md) `[DRAFT]` | Restore the derived versions        | When `versions.json` holds the right version and a derived version differs from it, write the derived versions from it again.              | VERSR-02.1, VERSR-02.2, VERSR-02.5                                     |
| [VERSH-03](entries/VERSH-03.md) `[DRAFT]` | Regenerate a version file           | When a generated version file does not embed its central version, write it again with its generator.                                       | VERSR-02.3                                                             |
| [VERSH-04](entries/VERSH-04.md) `[DRAFT]` | Regenerate a consumer lockfile      | When the lockfile of an isolated consumer records another version of a published package, rebuild that lockfile.                           | VERSR-02.4                                                             |
| [VERSH-05](entries/VERSH-05.md) `[DRAFT]` | Order the keys of versions.json     | When the keys of `versions.json#packages` are not in the order of the manifest, put them in that order.                                    | VERSR-01.3                                                             |
| [VERSH-06](entries/VERSH-06.md) `[DRAFT]` | Align a previous-generation version | When a package of a previous generation has a central version that differs from its `package.json` version, set the central version to it. | VERSR-02.1                                                             |

<!-- END GENERATED INDEX -->
