---
kind: definitions
prefix: DEPL
groups:
  Deployments: Terms for stacks, event records, aborted attempts, and legacy flat records under deployments/.
---

# Deployments definitions

The deployments rules, `DEPLR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPLD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                                    | Definitions | Full text                               |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ----------- | --------------------------------------- |
| [Deployments](#deployments) | Terms for stacks, event records, aborted attempts, and legacy flat records under deployments/. | 4           | [deployments.md](groups/deployments.md) |

## Deployments

| ID                                           | Name               | Aliases | Short definition                                                                                                                  | Issues |
| -------------------------------------------- | ------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [DEPLD-01](entries/DEPLD-01.md) `[STABLE]`   | Deployment stack   |         | One folder `deployments/<chain>/<stack>/` holding the full archived history of one deployed stack.                                |        |
| [DEPLD-02](entries/DEPLD-02.md) `[STABLE]`   | Event record       |         | One numbered folder `<seq>-<deploy\|upgrade\|hotfix>-v<release>-<YYYY-MM-DD>/` under a deployment stack.                          |        |
| [DEPLD-03](entries/DEPLD-03.md) `[STABLE]`   | Aborted attempt    |         | A folder `aborted/<YYYY-MM-DD>-<kind>-v<release>-<n>/` under a deployment stack for an unfinished attempt that sent transactions. |        |
| [DEPLD-04](entries/DEPLD-04.md) `[EVOLVING]` | Legacy flat record |         | A pre-folder deployment stack whose `deploy.config.json` sits directly inside `deployments/<chain>/<stack>/`.                     |        |

<!-- END GENERATED INDEX -->
