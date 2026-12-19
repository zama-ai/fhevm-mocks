---
kind: definitions
prefix: DOCS
groups:
  Docs: Documentation folder and export-map terms used by the docs rules.
---

# Docs definitions

The docs rules, `DOCSR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DOCSD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group         | Description                                                       | Definitions | Full text                 |
| ------------- | ----------------------------------------------------------------- | ----------- | ------------------------- |
| [Docs](#docs) | Documentation folder and export-map terms used by the docs rules. | 2           | [docs.md](groups/docs.md) |

## Docs

| ID                                         | Name        | Aliases | Short definition                                                                                                                                       | Issues |
| ------------------------------------------ | ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| [DOCSD-01](entries/DOCSD-01.md) `[STABLE]` | Docs folder |         | A package's `<package>/docs/` directory holding product documentation and `skills/`.                                                                   |        |
| [DOCSD-02](entries/DOCSD-02.md) `[STABLE]` | Export map  |         | The file `docs/export-map.json`, mapping product pages, PUBAPID-01 reference groups, and outside `zama-ai/fhevm` pages to their target paths and URLs. |        |

<!-- END GENERATED INDEX -->
