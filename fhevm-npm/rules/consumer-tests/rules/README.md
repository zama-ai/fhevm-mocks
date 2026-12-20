---
kind: rules
prefix: CONS
groups:
  Consumer tests: Read these rules before you add, edit, or run a consumer test or change npm-manifest.json#consumerTests.
---

# Consumer tests rules

How published payloads are proved by installing and resolving them physically and in isolation inside registered
consumers. The terms are in [definitions/](../definitions/README.md), `CONSD-<NN>`.

## Rule tags

A rule is `HOLD` when `./fhevm-npm-cli check --rule CONSR-<NN> --root .` exits 0 on the repository and its `issues`
field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `CONSR-`.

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

| Group                             | Description                                                                                              | Rules | Full text                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------------- |
| [Consumer tests](#consumer-tests) | Read these rules before you add, edit, or run a consumer test or change npm-manifest.json#consumerTests. | 4     | [consumer-tests.md](groups/consumer-tests.md) |

## Consumer tests

| ID                                      | Short rule                                                                                                                                                                                                                             | Old number | Issues   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------- |
| [CONSR-01](entries/CONSR-01.md) `[GAP]` | Every dev owner of an npm-distributed payload defines `test:consumer`, registers at least one consumer per exposed module format, and every registered consumer satisfies its kind, privacy, format, script, link, and lockfile rules. |            | CONSI-01 |
| [CONSR-02](entries/CONSR-02.md) `[GAP]` | Consumer tests install linked payloads physically with `--install-links` in a fresh directory outside the workspace, with packages released together installed together.                                                               |            | CONSI-03 |
| [CONSR-03](entries/CONSR-03.md) `[GAP]` | Consumer tests resolve each linked payload by package name in every exposed module format, trace declarations under `nodenext`, and keep every manifest-declared legacy declaration trace probe.                                       |            |          |
| [CONSR-04](entries/CONSR-04.md) `[GAP]` | Consumer tests that share external state outside their own process run one at a time.                                                                                                                                                  |            | CONSI-05 |

<!-- END GENERATED INDEX -->
