---
kind: definitions
prefix: CONS
groups:
  Consumer tests: Terms for registered consumers, isolated consumer runs, and declaration probes.
---

# Consumer tests definitions

The consumer tests rules, `CONSR-<NN>` in [rules/](../rules/README.md), use these terms with the meanings below.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `CONSD-`.

| Definition tag | Meaning                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `[STABLE]`     | The definition does not depend on the protocol design. It holds as long as the term exists.                               |
| `[EVOLVING]`   | The definition describes how the protocol works today. If the protocol design changes, the definition can change with it. |
| `[RETIRED]`    | The term is no longer used, or another definition replaces it. Keep the ID, and never give it to another term.            |

Before you write a rule that depends on an `[EVOLVING]` definition, read the definition again. A change to the definition can make the rule stale.

To read the full text of every live definition on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                             | Description                                                                     | Definitions | Full text                                     |
| --------------------------------- | ------------------------------------------------------------------------------- | ----------- | --------------------------------------------- |
| [Consumer tests](#consumer-tests) | Terms for registered consumers, isolated consumer runs, and declaration probes. | 3           | [consumer-tests.md](groups/consumer-tests.md) |

## Consumer tests

| ID                                         | Name                  | Aliases | Short definition                                                                                                                           | Issues |
| ------------------------------------------ | --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| [CONSD-01](entries/CONSD-01.md) `[STABLE]` | Registered consumer   |         | A manifest package listed under `npm-manifest.json#consumerTests` of an npm-distributed payload.                                           |        |
| [CONSD-02](entries/CONSD-02.md) `[STABLE]` | Isolated consumer run |         | Executing a registered consumer via `./fhevm-npm-cli test-consumer`.                                                                       |        |
| [CONSD-03](entries/CONSD-03.md) `[STABLE]` | Declaration probe     |         | The `tsc --traceResolution` check that `test-consumer` runs under `nodenext` on a one-line import of an installed npm-distributed payload. |        |

<!-- END GENERATED INDEX -->
