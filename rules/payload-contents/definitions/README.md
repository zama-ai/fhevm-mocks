---
kind: definitions
prefix: PAYL
groups:
  Payload contents: Terms for the payload whitelist, packaging linter gate, and shipped tarball.
---

# Payload contents definitions

The payload contents rules, `PAYLR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PAYLD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                                 | Description                                                                  | Definitions | Full text                                         |
| ------------------------------------- | ---------------------------------------------------------------------------- | ----------- | ------------------------------------------------- |
| [Payload contents](#payload-contents) | Terms for the payload whitelist, packaging linter gate, and shipped tarball. | 3           | [payload-contents.md](groups/payload-contents.md) |

## Payload contents

| ID                                         | Name                  | Aliases | Short definition                                                                                                                              | Issues |
| ------------------------------------------ | --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [PAYLD-01](entries/PAYLD-01.md) `[STABLE]` | Payload whitelist     |         | The `files` array of an npm-distributed payload's `package.json`, listing what ships and any `!` patterns for deliberately unpublished files. |        |
| [PAYLD-02](entries/PAYLD-02.md) `[STABLE]` | Packaging linter gate |         | The `check:publint` script on a dev owner that lints its built npm-distributed payload.                                                       |        |
| [PAYLD-03](entries/PAYLD-03.md) `[STABLE]` | Shipped tarball       |         | The `.tgz` archive produced by `./fhevm-npm-cli publish pack <payload>` for an npm-distributed payload.                                       |        |

<!-- END GENERATED INDEX -->
