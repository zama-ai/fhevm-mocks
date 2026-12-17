---
kind: issues
prefix: VEND
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Vendoring issues

The open work on the checks of the vendoring rules. A rule that an issue affects lists the issue in its `issues` field,
and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VENDI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 15     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                              | Short issue                                                                                                  | Old number |
| ------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ---------- |
| [VENDI-01](entries/VENDI-01.md) `[RETIRED]` | A rewrite on a file outside files                                  | No longer used.                                                                                              |            |
| [VENDI-02](entries/VENDI-02.md) `[RETIRED]` | Two copies of an entry that share a file                           | No longer used.                                                                                              |            |
| [VENDI-03](entries/VENDI-03.md) `[RETIRED]` | No schema requires a digest                                        | No longer used.                                                                                              |            |
| [VENDI-04](entries/VENDI-04.md) `[RETIRED]` | A vendoredFrom on an entry without a pinned copy                   | No longer used.                                                                                              |            |
| [VENDI-05](entries/VENDI-05.md) `[RETIRED]` | The local source is hard-coded, and a disagreement throws          | No longer used.                                                                                              |            |
| [VENDI-06](entries/VENDI-06.md) `[RETIRED]` | An owner neither published nor dev throws                          | No longer used.                                                                                              |            |
| [VENDI-07](entries/VENDI-07.md) `[RETIRED]` | The writers of VENDR-02 fail on a missing folder or a partial bump | No longer used.                                                                                              |            |
| [VENDI-08](entries/VENDI-08.md) `[RETIRED]` | A file that is not .sol in a pinned folder                         | No longer used.                                                                                              |            |
| [VENDI-09](entries/VENDI-09.md) `[RETIRED]` | sync vendored --ci skips and writes                                | No longer used.                                                                                              |            |
| [VENDI-10](entries/VENDI-10.md) `[RETIRED]` | A read failure and a wrong manifest value look alike               | No longer used.                                                                                              |            |
| [VENDI-11](entries/VENDI-11.md) `[TODO]`    | forge fmt at any version                                           | sync vendored and bump vendored format with whatever forge is on PATH.                                       |            |
| [VENDI-12](entries/VENDI-12.md) `[RETIRED]` | A repository the fetch cannot read                                 | No longer used.                                                                                              |            |
| [VENDI-13](entries/VENDI-13.md) `[RETIRED]` | The download cache is trusted on a file count                      | No longer used.                                                                                              |            |
| [VENDI-14](entries/VENDI-14.md) `[RETIRED]` | No check reads the tags of deployedFromOlder                       | No longer used.                                                                                              |            |
| [VENDI-15](entries/VENDI-15.md) `[TODO]`    | A writing bump records an altered cache slot                       | A writing bump vendored takes its digest and its copies from one cache slot, so an altered slot is recorded. |            |

<!-- END GENERATED INDEX -->
