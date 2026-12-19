---
kind: definitions
prefix: PUBAPI
groups:
  Public API: API reference and example-region terms used by the public API rules.
---

# Public API definitions

The public API rules, `PUBAPIR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PUBAPID-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                     | Description                                                          | Definitions | Full text                             |
| ------------------------- | -------------------------------------------------------------------- | ----------- | ------------------------------------- |
| [Public API](#public-api) | API reference and example-region terms used by the public API rules. | 2           | [public-api.md](groups/public-api.md) |

## Public API

| ID                                             | Name           | Aliases | Short definition                                                                               | Issues |
| ---------------------------------------------- | -------------- | ------- | ---------------------------------------------------------------------------------------------- | ------ |
| [PUBAPID-01](entries/PUBAPID-01.md) `[STABLE]` | API reference  |         | JSON files under `<package>/reference/` (one per public API item) plus `groups.json`.          |        |
| [PUBAPID-02](entries/PUBAPID-02.md) `[STABLE]` | Example region |         | Lines between `// [!region <name>]` and `// [!endregion <name>]` inside a tested example file. |        |

<!-- END GENERATED INDEX -->
