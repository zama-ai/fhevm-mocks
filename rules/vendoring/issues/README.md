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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 14     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                              | Short issue                                                                                                  | Old number |
| ------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ---------- |
| [VENDI-01](entries/VENDI-01.md) `[TODO]`    | A rewrite on a file outside files                                  | No check reports a rewrite whose file is not in files.                                                       |            |
| [VENDI-02](entries/VENDI-02.md) `[TODO]`    | Two copies of an entry that share a file                           | The loader rejects only identical copies, not two copies that write one file.                                |            |
| [VENDI-03](entries/VENDI-03.md) `[RETIRED]` | No schema requires a digest                                        | No longer used.                                                                                              |            |
| [VENDI-04](entries/VENDI-04.md) `[TODO]`    | A vendoredFrom on an entry without a pinned copy                   | No check reads the vendoredFrom of an entry that has no vendored field.                                      |            |
| [VENDI-05](entries/VENDI-05.md) `[RETIRED]` | The local source is hard-coded, and a disagreement throws          | No longer used.                                                                                              |            |
| [VENDI-06](entries/VENDI-06.md) `[TODO]`    | An owner neither published nor dev throws                          | check vendored-origin throws for a copy whose entry is neither published nor dev.                            |            |
| [VENDI-07](entries/VENDI-07.md) `[TODO]`    | The writers of VENDR-02 fail on a missing folder or a partial bump | sync vendored never creates a missing destination folder; bump vendored writes the manifest before the sync. |            |
| [VENDI-08](entries/VENDI-08.md) `[TODO]`    | A file that is not .sol in a pinned folder                         | A writing sync cannot remove a stray file from a pinned folder, and asks to record its digest.               |            |
| [VENDI-09](entries/VENDI-09.md) `[TODO]`    | sync vendored --ci skips and writes                                | --ci skips a digest-only source with exit 0, and writes the copies.                                          |            |
| [VENDI-10](entries/VENDI-10.md) `[TODO]`    | A read failure and a wrong manifest value look alike               | A failed download is a finding with exit 1, and a wrong value prints as a read failure.                      |            |
| [VENDI-11](entries/VENDI-11.md) `[TODO]`    | forge fmt at any version                                           | sync vendored and bump vendored format with whatever forge is on PATH.                                       |            |
| [VENDI-12](entries/VENDI-12.md) `[TODO]`    | A repository the fetch cannot read                                 | The schema takes any HTTPS repository; the fetch reads only github.com.                                      |            |
| [VENDI-13](entries/VENDI-13.md) `[TODO]`    | The download cache is trusted on a file count                      | A cached upstream tree is reused when its number of files matches.                                           |            |
| [VENDI-14](entries/VENDI-14.md) `[TODO]`    | No check reads the tags of deployedFromOlder                       | Nothing checks that the tag of a deployedFromOlder element names its commit.                                 |            |

<!-- END GENERATED INDEX -->
