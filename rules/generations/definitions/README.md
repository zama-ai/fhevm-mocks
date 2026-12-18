---
kind: definitions
prefix: GENE
groups:
  Generations: Which packages form a generation family, which generations of it are live, and what the cleartext generator renders.
---

# Generations definitions

The generations rules, `GENER-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `GENED-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                                                          | Definitions | Full text                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------- |
| [Generations](#generations) | Which packages form a generation family, which generations of it are live, and what the cleartext generator renders. | 4           | [generations.md](groups/generations.md) |

## Generations

| ID                                           | Name              | Aliases | Short definition                                                                                         | Issues |
| -------------------------------------------- | ----------------- | ------- | -------------------------------------------------------------------------------------------------------- | ------ |
| [GENED-01](entries/GENED-01.md) `[EVOLVING]` | Generation family |         | A set of dev packages, one for each generation, whose payloads all publish one npm name.                 |        |
| [GENED-02](entries/GENED-02.md) `[EVOLVING]` | Live generation   |         | A generation of a family that `npm-manifest.json#generations` names, as `current` or as `previous.path`. |        |
| [GENED-03](entries/GENED-03.md) `[EVOLVING]` | Cleartext face    |         | A file that `generate cleartext-config` writes from `cleartext-config.json`.                             |        |
| [GENED-04](entries/GENED-04.md) `[EVOLVING]` | Rotation          |         | The change that makes a new generation of a family current and the current one previous.                 |        |

<!-- END GENERATED INDEX -->
