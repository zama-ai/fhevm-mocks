---
kind: rules
prefix: PUBAPI
groups:
  Public API: API reference parity and runnable test-region examples.
---

# Public API rules

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PUBAPIR-`.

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

| Group                     | Description                                             | Rules | Full text                             |
| ------------------------- | ------------------------------------------------------- | ----- | ------------------------------------- |
| [Public API](#public-api) | API reference parity and runnable test-region examples. | 2     | [public-api.md](groups/public-api.md) |

## Public API

| ID                                          | Short rule                                                                                                                                                       | Old number | Issues     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| [PUBAPIR-01](entries/PUBAPIR-01.md) `[GAP]` | Every published API product keeps an API reference held equal to its source, with non-empty docs, current `doc.reviewedApi` digests, and complete `groups.json`. |            | PUBAPII-01 |
| [PUBAPIR-02](entries/PUBAPIR-02.md) `[GAP]` | Every example in an API reference names a runnable test region that calls or names the documented item.                                                          |            | PUBAPII-02 |

<!-- END GENERATED INDEX -->
