---
kind: issues
prefix: VEND
next-id: 26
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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 8      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                                               | Short issue                                                                                                                                     | Old number |
| ---------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [VENDI-16](entries/VENDI-16.md) `[TODO]` | A copy that no vendored element declares is invisible               | A file copied by hand into a package, with no `vendored` element, passes every vendoring check.                                                 |            |
| [VENDI-17](entries/VENDI-17.md) `[TODO]` | No tested recipe adds or deletes a vendored copy                    | Nothing tests how a copy is added or deleted, and the loader and the schema disagree on a new pin's `source.digest`.                            |            |
| [VENDI-18](entries/VENDI-18.md) `[TODO]` | VENDR-02 and VENDR-03 hold on a pinned copy with no recorded digest | `check --rule VENDR-02` and `VENDR-03` exit 0 on a pinned copy without `source.digest`, though VENDR-02.2 and VENDR-03.3 are not decided there. |            |
| [VENDI-19](entries/VENDI-19.md) `[TODO]` | Copies of two entries can overlap unseen                            | A file in a copy of one entry and a copy of another entry, or a copy under another entry's pinned copy, gets no finding.                        |            |
| [VENDI-20](entries/VENDI-20.md) `[TODO]` | The writers do not stop at a previous generation                    | `bump vendored` moves a pin under a previous generation, and `path-status` marks no `copied to:` line that reaches one.                         |            |
| [VENDI-21](entries/VENDI-21.md) `[TODO]` | bump vendored compares repositories with case                       | `bump vendored` takes two pins whose repositories differ only in ASCII case for two repositories, against VENDD-06.                             |            |
| [VENDI-22](entries/VENDI-22.md) `[TODO]` | No command says which files a deployed tree gives                   | `path-status` names `source` for every file of a pinned copy, also for a file whose content comes from its deployed tree.                       |            |
| [VENDI-25](entries/VENDI-25.md) `[TODO]` | No CI job runs check --rule VENDR-03                                | VENDR-03 reads upstream and needs forge, and no CI job runs it, so a pin that disagrees with its upstream reaches main.                         |            |

<!-- END GENERATED INDEX -->
