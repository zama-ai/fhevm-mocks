---
kind: howtos
prefix: CONS
groups:
  Consumer tests: Tasks for running isolated consumer tests and regenerating consumer lockfiles.
---

# Consumer tests how-tos

The steps of the consumer tests tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `CONSH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                             | Description                                                                    | Howtos | Full text                                     |
| --------------------------------- | ------------------------------------------------------------------------------ | ------ | --------------------------------------------- |
| [Consumer tests](#consumer-tests) | Tasks for running isolated consumer tests and regenerating consumer lockfiles. | 2      | [consumer-tests.md](groups/consumer-tests.md) |

## Consumer tests

| ID                                        | How-to                                   | Short how-to                                                                                                              | Fixes      |
| ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [CONSH-01](entries/CONSH-01.md) `[DRAFT]` | Run isolated consumer tests              | To build linked dependencies and run isolated consumer tests in CI mode (CONSR-02.1, CONSR-02.2, CONSR-03.1, CONSR-03.2). |            |
| [CONSH-02](entries/CONSH-02.md) `[DRAFT]` | Regenerate an isolated consumer lockfile | To rebuild a standalone registered consumer's committed package-lock.json (CONSR-01.3).                                   | CONSR-01.3 |

<!-- END GENERATED INDEX -->
