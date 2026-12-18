---
kind: issues
prefix: DIST
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Distribution issues

The open work on the checks of the distribution rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DISTI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 11     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                             | Short issue                                                                                                       | Old number |
| ------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------- |
| [DISTI-01](entries/DISTI-01.md) `[RETIRED]` | previous is a path, not an object                                 | No longer used.                                                                                                   |            |
| [DISTI-02](entries/DISTI-02.md) `[RETIRED]` | distribution is an array, and the data has no destinations        | No longer used.                                                                                                   |            |
| [DISTI-03](entries/DISTI-03.md) `[RETIRED]` | No CEL expression for the manifest constraints                    | No longer used.                                                                                                   |            |
| [DISTI-04](entries/DISTI-04.md) `[RETIRED]` | No publish guard                                                  | No longer used.                                                                                                   |            |
| [DISTI-05](entries/DISTI-05.md) `[RETIRED]` | npm and the Git copy compared only in the Soldeer workflow        | No longer used.                                                                                                   |            |
| [DISTI-06](entries/DISTI-06.md) `[RETIRED]` | No network check of the destinations                              | No longer used.                                                                                                   |            |
| [DISTI-07](entries/DISTI-07.md) `[TODO]`    | No write has run through the mirror engine yet                    | forge-mirror.sh and forge-mirror-by-hand.sh call the mirror command, but no release has been mirrored through it. |            |
| [DISTI-08](entries/DISTI-08.md) `[TODO]`    | No two-way push                                                   | no push of a two-way destination through mirror-<tag> and a pull request; no import has run here.                 |            |
| [DISTI-09](entries/DISTI-09.md) `[RETIRED]` | final-check fails on the releases before the forge install marker | No longer used.                                                                                                   |            |
| [DISTI-10](entries/DISTI-10.md) `[RETIRED]` | No publish guard step in the Soldeer workflow                     | No longer used.                                                                                                   |            |
| [DISTI-11](entries/DISTI-11.md) `[RETIRED]` | A rewritten destination is a "fix" item                           | No longer used.                                                                                                   |            |

<!-- END GENERATED INDEX -->
