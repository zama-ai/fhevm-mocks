---
kind: rules
prefix: DEPL
groups:
  Deployments: Read these rules before you add, relocate, or inspect any record under deployments/.
---

# Deployments rules

How archived deployment records under `deployments/` are named, structured, dated, linked, and kept immutable. The
terms are in [definitions/](../definitions/README.md), `DEPLD-<NN>`.

## Rule tags

A rule is `HOLD` when `./fhevm-npm-cli check --rule DEPLR-<NN> --root .` exits 0 on the repository and its `issues`
field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPLR-`.

| Rule tag     | Meaning                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed, or it relies on a definition or fact that went stale. The fix goes to the rule text. |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.                                                           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                                                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                                                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check.                                                 |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                          | Rules | Full text                               |
| --------------------------- | ------------------------------------------------------------------------------------ | ----- | --------------------------------------- |
| [Deployments](#deployments) | Read these rules before you add, relocate, or inspect any record under deployments/. | 4     | [deployments.md](groups/deployments.md) |

## Deployments

| ID                                       | Short rule                                                                                                                                                                                             | Old number | Issues |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------ |
| [DEPLR-01](entries/DEPLR-01.md) `[HOLD]` | Each stack lives at `deployments/<chain>/<stack>/` with contiguous numbered event folders from `00-deploy` and any unfinished attempts under `aborted/`.                                               |            |        |
| [DEPLR-02](entries/DEPLR-02.md) `[HOLD]` | Each record holds its config, tool commit, and required out-dir files with no scratch, `.git`, or `simulation`, matches its folder identity, and is dated by its defining transaction's UTC block day. |            |        |
| [DEPLR-03](entries/DEPLR-03.md) `[HOLD]` | Across a stack's events, generations, patches, dates, and defining blocks move forward, and every non-deploy event or attempt links to its predecessor's manifest by path and sha256.                  |            |        |
| [DEPLR-04](entries/DEPLR-04.md) `[HOLD]` | Landed records never change against the base ref, a legacy flat record may relocate once as a pure move, and no tool runs inside or hand-writes an archived record.                                    |            |        |

<!-- END GENERATED INDEX -->
