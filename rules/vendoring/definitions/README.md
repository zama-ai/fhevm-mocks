---
kind: definitions
prefix: VEND
groups:
  Vendoring: What a vendored copy is, which files it holds, what they must contain, and its digest.
---

# Vendoring definitions

The vendoring rules, `VENDR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VENDD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                   | Description                                                                            | Definitions | Full text                           |
| ----------------------- | -------------------------------------------------------------------------------------- | ----------- | ----------------------------------- |
| [Vendoring](#vendoring) | What a vendored copy is, which files it holds, what they must contain, and its digest. | 6           | [vendoring.md](groups/vendoring.md) |

## Vendoring

| ID                                         | Name                   | Aliases                            | Short definition                                                                                                                                                     | Issues |
| ------------------------------------------ | ---------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [VENDD-01](entries/VENDD-01.md) `[STABLE]` | Vendored copy          |                                    | An element of `vendored` in a workspace manifest entry: a folder `relPath` of the entry holding copies of `source`, and the `reason` there is no dependency instead. |        |
| [VENDD-02](entries/VENDD-02.md) `[STABLE]` | Local copy             |                                    | A vendored copy whose `source` is a folder of the workspace: the files `files` lists, each its source file after `renamed` and `rewrites`.                           |        |
| [VENDD-03](entries/VENDD-03.md) `[STABLE]` | Pinned copy            | pinned entry, pinned vendored copy | A vendored copy of the `.sol` files of a repository folder at a pin: a `commit` and an optional upstream `tag`.                                                      |        |
| [VENDD-04](entries/VENDD-04.md) `[STABLE]` | Folder digest          | content digest                     | The `sha256-` hash of every file of a folder, path and content; a pinned copy may record one, and implies one.                                                       |        |
| [VENDD-05](entries/VENDD-05.md) `[STABLE]` | Deployed tree          |                                    | The `.sol` files that a pinned copy's `deployed` names, one folder per deployed contract, at one commit.                                                             |        |
| [VENDD-06](entries/VENDD-06.md) `[STABLE]` | Same GitHub repository |                                    | Two GitHub repository URLs name the same repository when they are equal without a trailing `/`, a trailing `.git`, and ASCII case.                                   |        |

<!-- END GENERATED INDEX -->
