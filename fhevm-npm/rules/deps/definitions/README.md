---
kind: definitions
prefix: DEPS
groups:
  Dependencies: Dependency-pinning and grouping terms used by the dependencies rules.
---

# Dependencies definitions

The dependencies rules, `DEPSR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPSD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                         | Description                                                           | Definitions | Full text                                 |
| ----------------------------- | --------------------------------------------------------------------- | ----------- | ----------------------------------------- |
| [Dependencies](#dependencies) | Dependency-pinning and grouping terms used by the dependencies rules. | 3           | [dependencies.md](groups/dependencies.md) |

## Dependencies

| ID                                         | Name             | Aliases | Short definition                                                                                                                                      | Issues |
| ------------------------------------------ | ---------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [DEPSD-01](entries/DEPSD-01.md) `[STABLE]` | Exact root pin   |         | A dependency declared in the TOPOD-01 workspace root's `package.json` with an exact SemVer version (no `^`, `~`, or range operator).                  |        |
| [DEPSD-02](entries/DEPSD-02.md) `[STABLE]` | Manifest pin     |         | An entry in `npm-manifest.json#dependencies.pinned`, fixing one verbatim spec (exact, `^`/`~` range, or `npm:` alias) across manifests and lockfiles. |        |
| [DEPSD-03](entries/DEPSD-03.md) `[STABLE]` | Dependency group |         | Packages sharing one `dependencyGroup` value in `npm-manifest.json#packages.<key>.dependencyGroup`.                                                   |        |

<!-- END GENERATED INDEX -->
