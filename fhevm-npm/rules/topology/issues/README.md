---
kind: issues
prefix: TOPO
next-id: 25
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Topology issues

The open work on the checks of the topology rules. A rule that an issue affects lists the issue in its `issues` field,
and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOPOI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 6      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                             | Short issue                                                                                                                                                     | Old number |
| ---------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [TOPOI-03](entries/TOPOI-03.md) `[TODO]` | Paths the inventory check does not resolve        | check manifest-coverage does not check the docs.products keys or generator.                                                                                     |            |
| [TOPOI-17](entries/TOPOI-17.md) `[TODO]` | The package name match has no rule                | check names keeps NR-09 only to stay runnable; its package-name finding has no rule.                                                                            |            |
| [TOPOI-20](entries/TOPOI-20.md) `[TODO]` | No command lists the path fields                  | No command prints the path fields of the manifest schema with their path patterns, or the string fields that the TOPOR-02 check counts as not a path.           |            |
| [TOPOI-21](entries/TOPOI-21.md) `[TODO]` | The generated relPath is never probed             | The TOPOR-02 check neither probes nor reads `generated[].relPath`, so TOPOR-02.3 is not decided there and a value off its pattern is reported under TOPOR-02.1. |            |
| [TOPOI-23](entries/TOPOI-23.md) `[TODO]` | The below-root test is judged by its name         | The TOPOR-06.1 check passes when any one test is named `below the repository root`, whatever checks it runs.                                                    |            |
| [TOPOI-24](entries/TOPOI-24.md) `[TODO]` | The gate check reads only the run-fhevm-npm lines | The TOPOR-06.2 check sees only the gate lines that call `run-fhevm-npm`, allows `check fhetest-consistency` first by its name, and no command prints the gate.  |            |

<!-- END GENERATED INDEX -->
