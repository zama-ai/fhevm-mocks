---
kind: issues
prefix: GENE
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
  Books: Each issue is a change to another rule book, made when that book moves to a new area.
---

# Generations issues

The open work on the checks of the generations rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `GENEI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group           | Description                                                                            | Issues | Full text                   |
| --------------- | -------------------------------------------------------------------------------------- | ------ | --------------------------- |
| [Code](#code)   | Each issue is a change to the code repository, and a new or tighter check fails first. | 15     | [code.md](groups/code.md)   |
| [Books](#books) | Each issue is a change to another rule book, made when that book moves to a new area.  | 1      | [books.md](groups/books.md) |

## Code

| ID                                          | Issue                                                                                  | Short issue                                                                                          | Old number |
| ------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| [GENEI-01](entries/GENEI-01.md) `[RETIRED]` | check generations lets a previous generation nested in the current one pass            | No longer used.                                                                                      |            |
| [GENEI-02](entries/GENEI-02.md) `[TODO]`    | check generations skips a copy written at the generation folder itself                 | A local copy whose path is the generation folder, with nothing below it, is not checked.             |            |
| [GENEI-03](entries/GENEI-03.md) `[TODO]`    | check generations does not see an npm alias                                            | A dependency written as an npm alias of a family package is not resolved.                            |            |
| [GENEI-04](entries/GENEI-04.md) `[TODO]`    | check generations does not judge a file: tarball                                       | A `file:` dependency on a `.tgz` into a family is not judged.                                        |            |
| [GENEI-05](entries/GENEI-05.md) `[RETIRED]` | check generations reads only test:upgrade                                              | No longer used.                                                                                      |            |
| [GENEI-06](entries/GENEI-06.md) `[TODO]`    | No check reads which generation the Makefile tests for the upgrade                     | Nothing checks that the Makefile runs the upgrade scripts of the current dev package only.           |            |
| [GENEI-07](entries/GENEI-07.md) `[TODO]`    | check cleartext-config does not see a face of a generation no longer listed            | A cleartext face left for a generation that `appliesTo.generations` no longer lists is not compared. |            |
| [GENEI-08](entries/GENEI-08.md) `[TODO]`    | No command makes a rotation                                                            | A rotation is made by hand.                                                                          |            |
| [GENEI-09](entries/GENEI-09.md) `[TODO]`    | No test proves that the checks only read                                               | Nothing fails when a check writes the workspace.                                                     |            |
| [GENEI-10](entries/GENEI-10.md) `[TODO]`    | No check reads the test script of a family dev package                                 | Nothing checks that the script test of a family dev package leaves the upgrade suite out.            |            |
| [GENEI-12](entries/GENEI-12.md) `[TODO]`    | The generation checks still handle a family with no previous generation                | Branches for a missing previous are dead now that the schema requires it.                            |            |
| [GENEI-13](entries/GENEI-13.md) `[TODO]`    | No check tells a change to the published previous generation from a change to its copy | Nothing checks that a file listed in differs only lets the copy build and test in this workspace.    |            |
| [GENEI-14](entries/GENEI-14.md) `[TODO]`    | No check reads a cleartext value outside the faces                                     | Nothing checks that a value of cleartext-config.json is written by hand in no other file.            |            |
| [GENEI-15](entries/GENEI-15.md) `[RETIRED]` | A family with no previous generation is a fix item                                     | No longer used.                                                                                      |            |
| [GENEI-16](entries/GENEI-16.md) `[RETIRED]` | A pin missing from the clone is a fix item                                             | No longer used.                                                                                      |            |

## Books

| ID                                       | Issue                                       | Short issue                                                                       | Old number |
| ---------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------- | ---------- |
| [GENEI-11](entries/GENEI-11.md) `[TODO]` | R-04 and FR-03 state GENER-03 a second time | Global R-04 and forge FR-03 repeat the duties of GENER-03 and cite the old NR-27. |            |

<!-- END GENERATED INDEX -->
