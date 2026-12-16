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
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 16     | [code.md](groups/code.md) |

## Code

| ID                                          | Issue                                               | Short issue                                                                                                    | Old number |
| ------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------- |
| [TOPOI-01](entries/TOPOI-01.md) `[RETIRED]` | Quoted paths in the discovered set                  | No longer used.                                                                                                |            |
| [TOPOI-02](entries/TOPOI-02.md) `[TODO]`    | A key written twice                                 | check manifest-coverage misses a key written twice in packages.                                                |            |
| [TOPOI-03](entries/TOPOI-03.md) `[TODO]`    | Paths the inventory check does not resolve          | check manifest-coverage does not check tarballs.relPath, the docs.products keys or generator.                  |            |
| [TOPOI-04](entries/TOPOI-04.md) `[TODO]`    | Vendored source resolved from the repository root   | The inventory check resolves a string vendored[].source from the repository root, not the workspace root.      |            |
| [TOPOI-05](entries/TOPOI-05.md) `[RETIRED]` | Path fields with a pattern of their own             | No longer used.                                                                                                |            |
| [TOPOI-06](entries/TOPOI-06.md) `[RETIRED]` | Conditions missing from the schema                  | No longer used.                                                                                                |            |
| [TOPOI-07](entries/TOPOI-07.md) `[TODO]`    | Glob entries never shown failing                    | No test shows check workspaces failing on a glob entry in the real tree.                                       |            |
| [TOPOI-08](entries/TOPOI-08.md) `[TODO]`    | Shared member names never shown failing             | No test shows check workspaces failing on a name held by two published members in the real tree.               |            |
| [TOPOI-09](entries/TOPOI-09.md) `[TODO]`    | A member inside another root never shown failing    | No test shows check workspaces failing on a member of the `.` root that lies inside another installation root. |            |
| [TOPOI-10](entries/TOPOI-10.md) `[TODO]`    | A published name ending in -dev never shown failing | No test shows check names failing on a published package whose name ends in -dev.                              |            |
| [TOPOI-11](entries/TOPOI-11.md) `[TODO]`    | A target of another kind never shown failing        | No test shows the ownership checks failing on a publishedRelPath whose target is not a published entry.        |            |
| [TOPOI-12](entries/TOPOI-12.md) `[TODO]`    | What pack:tarball runs                              | check scripts checks that pack:tarball is set, not what it runs.                                               |            |
| [TOPOI-13](entries/TOPOI-13.md) `[TODO]`    | A workspace path passed as a pathspec               | forge-fhevm-std-parity.ts passes the workspace path foundry/forge-fhevm-std/pkg as a git pathspec.             |            |
| [TOPOI-14](entries/TOPOI-14.md) `[TODO]`    | No test below the repository root                   | No test runs the checks with the workspace root below the repository root.                                     |            |
| [TOPOI-15](entries/TOPOI-15.md) `[TODO]`    | The gate runs checks before check manifest-coverage | The recipe check-npm-cli-pre-build runs check foundry and check json-schemas before check manifest-coverage.   |            |
| [TOPOI-16](entries/TOPOI-16.md) `[RETIRED]` | Every string field of the schema classified         | No longer used.                                                                                                |            |

<!-- END GENERATED INDEX -->
