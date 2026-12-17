---
kind: definitions
prefix: PKGF
groups:
  package.json fields: Which package.json files the rules read, the paths their fields name, and the module formats they declare.
---

# package.json fields definitions

The package.json rules, `PKGFR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PKGFD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                                      | Description                                                                                                | Definitions | Full text                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------- |
| [package.json fields](#packagejson-fields) | Which package.json files the rules read, the paths their fields name, and the module formats they declare. | 3           | [packagejson-fields.md](groups/packagejson-fields.md) |

## package.json fields

| ID                                         | Name                    | Aliases | Short definition                                                                                                                                                                                                                                                          | Issues |
| ------------------------------------------ | ----------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [PKGFD-01](entries/PKGFD-01.md) `[STABLE]` | Listed package.json     |         | The `package.json` in the folder of a key that `list-packages` prints with its kind, in this repository; never the validator's, a build output's, or a render's.                                                                                                          |        |
| [PKGFD-02](entries/PKGFD-02.md) `[STABLE]` | Entry point             |         | A string at a path field of a listed package.json, read as a path from its folder: the value of `main`, `module`, `types`, `typings`, `bin`, `package.json#browser`, or a leaf of `exports`, `imports` (starting `.` or `/`), `typesVersions`; its target is that string. |        |
| [PKGFD-03](entries/PKGFD-03.md) `[STABLE]` | Declared module formats |         | The set of `cjs` and `esm` that a listed package.json declares in its fields (`import`/`require` conditions, `module`, `main`, `package.json#type`), never read from the files.                                                                                           |        |

<!-- END GENERATED INDEX -->
