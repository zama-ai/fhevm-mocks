---
kind: issues
prefix: TOPO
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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 24     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                                       | Short issue                                                                                                                                                         | Old number |
| ------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [TOPOI-01](entries/TOPOI-01.md) `[RETIRED]` | Quoted paths in the discovered set                          | No longer used.                                                                                                                                                     |            |
| [TOPOI-02](entries/TOPOI-02.md) `[RETIRED]` | A key written twice                                         | No longer used.                                                                                                                                                     |            |
| [TOPOI-03](entries/TOPOI-03.md) `[TODO]`    | Paths the inventory check does not resolve                  | check manifest-coverage does not check the docs.products keys or generator.                                                                                         |            |
| [TOPOI-04](entries/TOPOI-04.md) `[RETIRED]` | Vendored source resolved from the repository root           | No longer used.                                                                                                                                                     |            |
| [TOPOI-05](entries/TOPOI-05.md) `[RETIRED]` | Path fields with a pattern of their own                     | No longer used.                                                                                                                                                     |            |
| [TOPOI-06](entries/TOPOI-06.md) `[RETIRED]` | Conditions missing from the schema                          | No longer used.                                                                                                                                                     |            |
| [TOPOI-07](entries/TOPOI-07.md) `[RETIRED]` | Glob entries never shown failing                            | No longer used.                                                                                                                                                     |            |
| [TOPOI-08](entries/TOPOI-08.md) `[RETIRED]` | Shared member names never shown failing                     | No longer used.                                                                                                                                                     |            |
| [TOPOI-09](entries/TOPOI-09.md) `[RETIRED]` | A member inside another root never shown failing            | No longer used.                                                                                                                                                     |            |
| [TOPOI-10](entries/TOPOI-10.md) `[RETIRED]` | A published name ending in -dev never shown failing         | No longer used.                                                                                                                                                     |            |
| [TOPOI-11](entries/TOPOI-11.md) `[RETIRED]` | A target of another kind never shown failing                | No longer used.                                                                                                                                                     |            |
| [TOPOI-12](entries/TOPOI-12.md) `[RETIRED]` | What pack:tarball runs                                      | No longer used.                                                                                                                                                     |            |
| [TOPOI-13](entries/TOPOI-13.md) `[RETIRED]` | A workspace path passed as a pathspec                       | No longer used.                                                                                                                                                     |            |
| [TOPOI-14](entries/TOPOI-14.md) `[RETIRED]` | No test below the repository root                           | No longer used.                                                                                                                                                     |            |
| [TOPOI-15](entries/TOPOI-15.md) `[RETIRED]` | The gate runs checks before check manifest-coverage         | No longer used.                                                                                                                                                     |            |
| [TOPOI-16](entries/TOPOI-16.md) `[RETIRED]` | Every string field of the schema classified                 | No longer used.                                                                                                                                                     |            |
| [TOPOI-17](entries/TOPOI-17.md) `[TODO]`    | The package name match has no rule                          | check names keeps NR-09 only to stay runnable; its package-name finding has no rule.                                                                                |            |
| [TOPOI-18](entries/TOPOI-18.md) `[TODO]`    | The banner limits are printed nowhere                       | No command prints how many first lines and first bytes of a file can hold a generated banner.                                                                       |            |
| [TOPOI-19](entries/TOPOI-19.md) `[RETIRED]` | The banner check reads only the first 4,096 bytes of a file | No longer used.                                                                                                                                                     |            |
| [TOPOI-20](entries/TOPOI-20.md) `[TODO]`    | No command lists the path fields                            | No command prints the path fields of the manifest schema with their path patterns, or the string fields that the TOPOR-02 check counts as not a path.               |            |
| [TOPOI-21](entries/TOPOI-21.md) `[TODO]`    | The generated relPath is never probed                       | The TOPOR-02 check neither probes nor reads `generated[].relPath`, so TOPOR-02.3 is not decided there and a value off its pattern is reported under TOPOR-02.1.     |            |
| [TOPOI-22](entries/TOPOI-22.md) `[TODO]`    | The repository-root check sees a root only by name          | The TOPOR-06.1 check finds a use of the repository root only by names that no command prints, and a reviewer, not the check, judges that each use serves git alone. |            |
| [TOPOI-23](entries/TOPOI-23.md) `[TODO]`    | The below-root test is judged by its name                   | The TOPOR-06.2 check passes when any one test is named `below the repository root`, whatever checks it runs.                                                        |            |
| [TOPOI-24](entries/TOPOI-24.md) `[TODO]`    | The gate check reads only the run-fhevm-npm lines           | The TOPOR-06.3 check sees only the gate lines that call `run-fhevm-npm`, allows `check fhetest-consistency` first by its name, and no command prints the gate.      |            |

<!-- END GENERATED INDEX -->
