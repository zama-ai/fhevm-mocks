---
kind: definitions
prefix: TOOL
groups:
  Tooling: TypeScript, linter, and test-port concepts used by the tooling rules.
---

# Tooling definitions

The tooling rules, `TOOLR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOOLD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group               | Description                                                           | Definitions | Full text                       |
| ------------------- | --------------------------------------------------------------------- | ----------- | ------------------------------- |
| [Tooling](#tooling) | TypeScript, linter, and test-port concepts used by the tooling rules. | 4           | [tooling.md](groups/tooling.md) |

## Tooling

| ID                                           | Name                        | Aliases | Short definition                                                                                                                                                                       | Issues |
| -------------------------------------------- | --------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [TOOLD-01](entries/TOOLD-01.md) `[STABLE]`   | Solution-style tsconfig     |         | A `tsconfig*.json` whose effective config has `"files": []`, a non-empty `references` array, and no non-empty `include`.                                                               |        |
| [TOOLD-02](entries/TOOLD-02.md) `[STABLE]`   | Portable package            |         | A TOPOD-06 published package or a workspace-native template at `<owner>/pkg` whose parent `<owner>` is a `…-dev` package in TOPOD-03.                                                  |        |
| [TOOLD-03](entries/TOOLD-03.md) `[STABLE]`   | Shared ESLint layout module |         | A file `<dir>/eslint.<lower-kebab>.mjs` in a subdirectory below the workspace root and outside every TOPOD-03 package, shared by at least two packages below `<dir>`.                  |        |
| [TOOLD-04](entries/TOOLD-04.md) `[EVOLVING]` | Test port registry          |         | The JSON file named by `npm-manifest.json#tooling.testPorts.configPath` at the workspace root, mapping each port-owning group to a `[first, last]` JSON integer range and named ports. |        |

<!-- END GENERATED INDEX -->
