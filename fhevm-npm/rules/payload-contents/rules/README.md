---
kind: rules
prefix: PAYL
groups:
  Payload contents: Read these rules before you change a published payload's files, license, README, exports, packaging linters, or tarball packing.
---

# Payload contents rules

What an npm-distributed payload ships, how its public surface and packaging linters are declared, and how its tarball
is verified before publication. The terms are in [definitions/](../definitions/README.md), `PAYLD-<NN>`.

## Rule tags

A rule is `HOLD` when `./fhevm-npm-cli check --rule PAYLR-<NN> --root .` exits 0 on the repository and its `issues`
field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PAYLR-`.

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

| Group                                 | Description                                                                                                                      | Rules | Full text                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------- |
| [Payload contents](#payload-contents) | Read these rules before you change a published payload's files, license, README, exports, packaging linters, or tarball packing. | 4     | [payload-contents.md](groups/payload-contents.md) |

## Payload contents

| ID                                       | Short rule                                                                                                                                                                                                                                               | Old number | Issues |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| [PAYLR-01](entries/PAYLR-01.md) `[GAP]`  | Every npm-distributed payload declares `files` covering every file in its folder (or excluding it with `!`), ships `README.md` and `LICENSE` in `files`, and every published package carries the configured SPDX `license` and a regular `LICENSE` file. |            |        |
| [PAYLR-02](entries/PAYLR-02.md) `[HOLD]` | Every npm-distributed payload declares a minimal `exports` map, and no internal consumer or Git-only package declares `exports`.                                                                                                                         |            |        |
| [PAYLR-03](entries/PAYLR-03.md) `[HOLD]` | Every dev owner of an npm-distributed payload defines `check` and `check:publint` (`publint --strict ./pkg`, plus `attw --pack ./pkg` when shipping types), and never calls `pack:tarball` from `compile`.                                               |            |        |
| [PAYLR-04](entries/PAYLR-04.md) `[HOLD]` | Every shipped tarball carries no `file:` dependency specs, carries the central version and every declared entry point, passes registry and audit checks before publication, and is published only from `publish pack` in `publish order`.                |            |        |

<!-- END GENERATED INDEX -->
