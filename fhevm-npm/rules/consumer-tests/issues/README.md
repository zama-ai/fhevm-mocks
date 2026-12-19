---
kind: issues
prefix: CONS
groups:
  Code: Each issue is a change to the code repository, and a new or tighter check fails first.
---

# Consumer tests issues

The open work on the checks of the consumer tests rules. A rule that an issue affects lists the issue in its `issues`
field, and the issue names the sub-rules it affects.

When an issue is closed, remove its ID from the `issues` field of each rule it affects, then retire it.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `CONSI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                                            | Issues | Full text                 |
| ------------- | -------------------------------------------------------------------------------------- | ------ | ------------------------- |
| [Code](#code) | Each issue is a change to the code repository, and a new or tighter check fails first. | 5      | [code.md](groups/code.md) |

## Code

| ID                                       | Issue                                                                                    | Short issue                                                                                                                      | Old number |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [CONSI-01](entries/CONSI-01.md) `[TODO]` | Callers invoking internal test:consumer:* stages pass check scripts                      | No check refuses a Makefile target or workflow step that invokes an internal `test:consumer:*` stage instead of `test:consumer`. |            |
| [CONSI-02](entries/CONSI-02.md) `[TODO]` | test-consumer allows --output or TMPDIR inside the workspace checkout                    | `test-consumer` refuses only the filesystem root as an output directory, allowing an install inside the workspace root.          |            |
| [CONSI-03](entries/CONSI-03.md) `[TODO]` | test-consumer does not install a full release set together                               | `test-consumer` installs only directly and transitively linked dependencies, not every package in a release set.                 |            |
| [CONSI-04](entries/CONSI-04.md) `[TODO]` | test-consumer skips name resolution and declaration probe for bare main paths without ./ | A payload whose `main` is a bare path (`index.js` without `./`) is treated as having no root entry point and skipped.            |            |
| [CONSI-05](entries/CONSI-05.md) `[TODO]` | check scripts requires --test-concurrency=1 on every node --test consumer fixture        | `validateScripts` enforces `--test-concurrency=1` on all `node --test` consumer fixtures, even those sharing no external state.  |            |

<!-- END GENERATED INDEX -->
