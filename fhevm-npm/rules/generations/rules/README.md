---
kind: rules
prefix: GENE
groups:
  Generations: Read these rules before you change a package of a generation family, its dependencies, its copies, its pin or cleartext-config.json.
---

# Generations rules

Which generations of a family are live, what may depend on each, what the previous one must equal, and what the
cleartext generator renders. The terms are in [definitions/](../definitions/README.md), `GENED-<NN>`.

## Rule tags

A rule is `HOLD` when `./fhevm-npm-cli check --rule GENER-<NN> --root .` exits 0 on the repository and its `issues`
field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `GENER-`.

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

| Group                       | Description                                                                                                                          | Rules | Full text                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----- | --------------------------------------- |
| [Generations](#generations) | Read these rules before you change a package of a generation family, its dependencies, its copies, its pin or cleartext-config.json. | 5     | [generations.md](groups/generations.md) |

## Generations

| ID                                      | Short rule                                                                                                                         | Old number | Issues                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------- |
| [GENER-01](entries/GENER-01.md) `[GAP]` | Every place that names the generations of a family names exactly its two live ones.                                                |            | GENEI-12                               |
| [GENER-02](entries/GENER-02.md) `[GAP]` | Only the current generation is used; the previous one serves the upgrade suite of the current one alone.                           |            | GENEI-03, GENEI-04, GENEI-06, GENEI-10 |
| [GENER-03](entries/GENER-03.md) `[GAP]` | The previous generation equals the commit its origin pins, except the files `differs` lists.                                       |            | GENEI-11, GENEI-13                     |
| [GENER-04](entries/GENER-04.md) `[GAP]` | `cleartext-config.json` is the only source of the cleartext values, and every face equals what `generate cleartext-config` writes. |            | GENEI-07, GENEI-14                     |
| [GENER-05](entries/GENER-05.md) `[GAP]` | An agent makes a rotation only when the user asks, and a check command writes the workspace only through an option.                |            | GENEI-08, GENEI-09                     |

<!-- END GENERATED INDEX -->
