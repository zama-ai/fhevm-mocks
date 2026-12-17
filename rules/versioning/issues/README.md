---
kind: issues
prefix: VERS
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Versioning issues

The open work on the checks of the versioning rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VERSI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 12     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                                              | Short issue                                                                                                 | Old number |
| ------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------- |
| [VERSI-01](entries/VERSI-01.md) `[RETIRED]` | A leading zero in a prerelease identifier passes                                   | No longer used.                                                                                             |            |
| [VERSI-02](entries/VERSI-02.md) `[RETIRED]` | A lockfile entry with no version is skipped                                        | No longer used.                                                                                             |            |
| [VERSI-03](entries/VERSI-03.md) `[RETIRED]` | The expected range is found by name                                                | No longer used.                                                                                             |            |
| [VERSI-04](entries/VERSI-04.md) `[RETIRED]` | No command decides VERSR-01.4                                                      | No longer used.                                                                                             |            |
| [VERSI-05](entries/VERSI-05.md) `[RETIRED]` | The generated version files are listed in code                                     | No longer used.                                                                                             |            |
| [VERSI-06](entries/VERSI-06.md) `[RETIRED]` | version apply rewrites a previous generation's package                             | No longer used.                                                                                             |            |
| [VERSI-07](entries/VERSI-07.md) `[RETIRED]` | version apply accepts a central version below a release                            | No longer used.                                                                                             |            |
| [VERSI-08](entries/VERSI-08.md) `[RETIRED]` | version apply writes a previous generation's package.json                          | No longer used.                                                                                             |            |
| [VERSI-09](entries/VERSI-09.md) `[RETIRED]` | version apply judges only the changed central versions against the releases        | No longer used.                                                                                             |            |
| [VERSI-10](entries/VERSI-10.md) `[RETIRED]` | The worktree condition of version apply is said nowhere                            | No longer used.                                                                                             |            |
| [VERSI-11](entries/VERSI-11.md) `[TODO]`    | check --rule VERSR-01 hides a missing key behind an undecided CEL rule             | check --rule VERSR-01 exits 2 with no VERSR-01.2 line when a published package has no key in versions.json. |            |
| [VERSI-12](entries/VERSI-12.md) `[TODO]`    | version apply drops the release guard without a word when the tags are not fetched | Without the tags, version apply judges no central version against the releases and does not say so.         |            |

<!-- END GENERATED INDEX -->
