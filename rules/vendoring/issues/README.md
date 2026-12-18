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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 25     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                               | Short issue                                                                                                                                     | Old number |
| ------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [VENDI-01](entries/VENDI-01.md) `[RETIRED]` | A rewrite on a file outside files                                   | No longer used.                                                                                                                                 |            |
| [VENDI-02](entries/VENDI-02.md) `[RETIRED]` | Two copies of an entry that share a file                            | No longer used.                                                                                                                                 |            |
| [VENDI-03](entries/VENDI-03.md) `[RETIRED]` | No schema requires a digest                                         | No longer used.                                                                                                                                 |            |
| [VENDI-04](entries/VENDI-04.md) `[RETIRED]` | A vendoredFrom on an entry without a pinned copy                    | No longer used.                                                                                                                                 |            |
| [VENDI-05](entries/VENDI-05.md) `[RETIRED]` | The local source is hard-coded, and a disagreement throws           | No longer used.                                                                                                                                 |            |
| [VENDI-06](entries/VENDI-06.md) `[RETIRED]` | An owner neither published nor dev throws                           | No longer used.                                                                                                                                 |            |
| [VENDI-07](entries/VENDI-07.md) `[RETIRED]` | The writers of VENDR-02 fail on a missing folder or a partial bump  | No longer used.                                                                                                                                 |            |
| [VENDI-08](entries/VENDI-08.md) `[RETIRED]` | A file that is not .sol in a pinned folder                          | No longer used.                                                                                                                                 |            |
| [VENDI-09](entries/VENDI-09.md) `[RETIRED]` | sync vendored --ci skips and writes                                 | No longer used.                                                                                                                                 |            |
| [VENDI-10](entries/VENDI-10.md) `[RETIRED]` | A read failure and a wrong manifest value look alike                | No longer used.                                                                                                                                 |            |
| [VENDI-11](entries/VENDI-11.md) `[RETIRED]` | forge fmt at any version                                            | No longer used.                                                                                                                                 |            |
| [VENDI-12](entries/VENDI-12.md) `[RETIRED]` | A repository the fetch cannot read                                  | No longer used.                                                                                                                                 |            |
| [VENDI-13](entries/VENDI-13.md) `[RETIRED]` | The download cache is trusted on a file count                       | No longer used.                                                                                                                                 |            |
| [VENDI-14](entries/VENDI-14.md) `[RETIRED]` | No check reads the tags of deployedFromOlder                        | No longer used.                                                                                                                                 |            |
| [VENDI-15](entries/VENDI-15.md) `[RETIRED]` | A writing bump records an altered cache slot                        | No longer used.                                                                                                                                 |            |
| [VENDI-16](entries/VENDI-16.md) `[TODO]`    | A copy that no vendored element declares is invisible               | A file copied by hand into a package, with no `vendored` element, passes every vendoring check.                                                 |            |
| [VENDI-17](entries/VENDI-17.md) `[TODO]`    | No tested recipe adds or deletes a vendored copy                    | Nothing tests how a copy is added or deleted, and the loader and the schema disagree on a new pin's `source.digest`.                            |            |
| [VENDI-18](entries/VENDI-18.md) `[TODO]`    | VENDR-02 and VENDR-03 hold on a pinned copy with no recorded digest | `check --rule VENDR-02` and `VENDR-03` exit 0 on a pinned copy without `source.digest`, though VENDR-02.2 and VENDR-03.3 are not decided there. |            |
| [VENDI-19](entries/VENDI-19.md) `[TODO]`    | Copies of two entries can overlap unseen                            | A file in a copy of one entry and a copy of another entry, or a copy under another entry's pinned copy, gets no finding.                        |            |
| [VENDI-20](entries/VENDI-20.md) `[TODO]`    | The writers do not stop at a previous generation                    | `bump vendored` moves a pin under a previous generation, and `path-status` marks no `copied to:` line that reaches one.                         |            |
| [VENDI-21](entries/VENDI-21.md) `[TODO]`    | bump vendored compares repositories with case                       | `bump vendored` takes two pins whose repositories differ only in ASCII case for two repositories, against VENDD-06.                             |            |
| [VENDI-22](entries/VENDI-22.md) `[TODO]`    | No command says which files a deployed tree gives                   | `path-status` names `source` for every file of a pinned copy, also for a file whose content comes from its deployed tree.                       |            |
| [VENDI-23](entries/VENDI-23.md) `[RETIRED]` | Nothing decides VENDR-01.7                                          | No longer used.                                                                                                                                 |            |
| [VENDI-24](entries/VENDI-24.md) `[RETIRED]` | Nothing decides VENDR-02.3                                          | No longer used.                                                                                                                                 |            |
| [VENDI-25](entries/VENDI-25.md) `[TODO]`    | No CI job runs check --rule VENDR-03                                | VENDR-03 reads upstream and needs forge, and no CI job runs it, so a pin that disagrees with its upstream reaches main.                         |            |

<!-- END GENERATED INDEX -->
