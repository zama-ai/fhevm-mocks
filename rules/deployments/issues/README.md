---
kind: issues
prefix: DEPL
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Deployments issues

The open work on the checks of the deployments rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPLI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 7      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                                                             | Severity | Short issue                                                                                                                    | Old number |
| ---------------------------------------- | --------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| [DEPLI-01](entries/DEPLI-01.md) `[TODO]` | Nested .git and off-root forge scratch pass check deployments                     | high     | `deployments.ts` checks `.git` only at the record root and forge scratch only directly under `outDir`.                         |            |
| [DEPLI-02](entries/DEPLI-02.md) `[TODO]` | Deploy records may omit event.json and packageVersion unconditionally             | high     | The deployment check excuses missing `event.json` and `packageVersion` on any deploy instead of only pre-`toolCommit` records. |            |
| [DEPLI-03](entries/DEPLI-03.md) `[TODO]` | Missing or non-string admin in record config skips admin comparison               | critical | The deployment check compares `config.admin` against `manifest.admin` only when `config.admin` is a string.                    |            |
| [DEPLI-04](entries/DEPLI-04.md) `[TODO]` | Upgrade and hotfix defining transaction is not verified as ACLOwner.upgrade       | critical | The deployment check accepts any journal transaction between `first` and `last` as `defining` for an upgrade or hotfix.        |            |
| [DEPLI-05](entries/DEPLI-05.md) `[TODO]` | Attempt first transaction is not checked to be the journal's lowest block         | high     | `deployments.ts` checks only that `event.json#first` is in `journal.jsonl`, not that it has the lowest block.                  |            |
| [DEPLI-06](entries/DEPLI-06.md) `[TODO]` | Deploy without event.json skips defining-block order check                        | high     | When a deploy omits `event.json`, `deployments.ts` skips checking that the next event's defining block is higher.              |            |
| [DEPLI-07](entries/DEPLI-07.md) `[TODO]` | Attempt linking through a kept manifest copy fails before the copy allowance runs | high     | `deployments.ts` resolves an attempt target by exact manifest path, rejecting a byte-identical copy in the attempt folder.     |            |

<!-- END GENERATED INDEX -->
