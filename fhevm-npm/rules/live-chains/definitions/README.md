---
kind: definitions
prefix: LIVE
groups:
  Live chains: Terms for the chains config, deployed-address copies, FHETest deployments, and live host chains.
---

# Live chains definitions

The live chains rules, `LIVER-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LIVED-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                                      | Definitions | Full text                               |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ----------- | --------------------------------------- |
| [Live chains](#live-chains) | Terms for the chains config, deployed-address copies, FHETest deployments, and live host chains. | 4           | [live-chains.md](groups/live-chains.md) |

## Live chains

| ID                                           | Name                  | Aliases | Short definition                                                                                                                               | Issues |
| -------------------------------------------- | --------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [LIVED-01](entries/LIVED-01.md) `[STABLE]`   | Chains config         |         | `fhevm-chains.config.json` at the workspace root, the one source of deployed FHEVM addresses rendered from the protocol registry.              |        |
| [LIVED-02](entries/LIVED-02.md) `[STABLE]`   | Deployed-address copy |         | Any workspace file outside `fhevm-chains.config.json` that carries deployed FHEVM host, gateway, or relayer addresses.                         |        |
| [LIVED-03](entries/LIVED-03.md) `[STABLE]`   | FHETest deployment    |         | An entry of `fhetest-deployments.json` under `networks.<group>.<host>` recording a live FHETest contract and its deploy and seed blocks.       |        |
| [LIVED-04](entries/LIVED-04.md) `[EVOLVING]` | Live host chain       |         | A `mainnet` or `testnet` `<group>.<host>` chain of `fhevm-chains.config.json` whose live host contracts are checked against vendored versions. |        |

<!-- END GENERATED INDEX -->
