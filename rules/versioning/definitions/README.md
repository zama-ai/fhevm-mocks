---
kind: definitions
prefix: VERS
groups:
  Versioning: What the central version of a published package is, its copies, its rendered range, its releases and the branch's line.
---

# Versioning definitions

The versioning rules, `VERSR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VERSD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                     | Description                                                                                                             | Definitions | Full text                             |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------- |
| [Versioning](#versioning) | What the central version of a published package is, its copies, its rendered range, its releases and the branch's line. | 5           | [versioning.md](groups/versioning.md) |

## Versioning

| ID                                         | Name                | Aliases | Short definition                                                                                                                                                                 | Issues |
| ------------------------------------------ | ------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [VERSD-01](entries/VERSD-01.md) `[STABLE]` | Central version     |         | The value of `versions.json#packages.<key>` for a published package: the authority for its version; in a previous generation, it must equal the frozen `package.json`.           |        |
| [VERSD-02](entries/VERSD-02.md) `[STABLE]` | Derived version     |         | A value at one of the places VERSR-02 lists, which VERSR-02 holds to its VERSD-01 central version.                                                                               |        |
| [VERSD-03](entries/VERSD-03.md) `[STABLE]` | Rendered range      |         | For a TOPOD-06 published package at central version `V`: `~V`, or exactly `V` when `V` is a prerelease.                                                                          |        |
| [VERSD-04](entries/VERSD-04.md) `[STABLE]` | Release             |         | A version `X.Y.Z`, no prerelease part, of a package: the tag `vX.Y.Z` of this repository exists and the package's `package.json` says `X.Y.Z` at it.                             |        |
| [VERSD-05](entries/VERSD-05.md) `[STABLE]` | Branch release line |         | The `X.Y` of the current generation; absent without `generations`, when every current generation is in `versioning.neverReleasedGenerations`, or when the others name two lines. |        |

<!-- END GENERATED INDEX -->
