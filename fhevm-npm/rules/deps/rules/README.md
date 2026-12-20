---
kind: rules
prefix: DEPS
groups:
  Dependencies: Member links, declared usage, forbidden/pinned specs, root pins, dependency groups, and ordering.
---

# Dependencies rules

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPSR-`.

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

| Group                         | Description                                                                                       | Rules | Full text                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------- | ----- | ----------------------------------------- |
| [Dependencies](#dependencies) | Member links, declared usage, forbidden/pinned specs, root pins, dependency groups, and ordering. | 5     | [dependencies.md](groups/dependencies.md) |

## Dependencies

| ID                                       | Short rule                                                                                                                                                                                                           | Old number | Issues                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------- |
| [DEPSR-01](entries/DEPSR-01.md) `[GAP]`  | Members link members by relative directory `file:` links (never `file:*.tgz`), and outside consumers link workspace payloads by directory `file:` links.                                                             |            | DEPSI-02                     |
| [DEPSR-02](entries/DEPSR-02.md) `[GAP]`  | Private development packages declare every imported package and invoked script binary, non-walking tools list hoisted `node_modules`, and published payloads never import `…-dev` packages.                          |            | DEPSI-03, DEPSI-04           |
| [DEPSR-03](entries/DEPSR-03.md) `[HOLD]` | Forbidden dependencies require exact package exceptions, and manifest-pinned dependencies match verbatim across manifests and lockfiles.                                                                             |            |                              |
| [DEPSR-04](entries/DEPSR-04.md) `[GAP]`  | The workspace root pins shared dependencies, private packages repeat root specs verbatim, dev packages use `devDependencies` only, published floors equal exact root pins, and non-packages declare no dependencies. |            | DEPSI-06, DEPSI-07, DEPSI-08 |
| [DEPSR-05](entries/DEPSR-05.md) `[GAP]`  | Per-group dependencies stay in members, siblings in a dependency group declare identical specs, and every dependency section is alphabetically ordered.                                                              |            | DEPSI-09, DEPSI-10           |

<!-- END GENERATED INDEX -->
