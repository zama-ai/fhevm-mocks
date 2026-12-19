---
kind: howtos
prefix: LIVE
groups:
  Live chains: Tasks to sync live-chain addresses, regenerate copies, and update pinned fork blocks.
---

# Live chains how-tos

The steps of the live chains tasks. A how-to that fixes the break of a sub-rule lists it in its `fixes` field.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LIVEH-`.

| How-to tag  | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `[DRAFT]`   | The steps are written but no agent has run them end to end yet.                                                     |
| `[TESTED]`  | An agent ran every step end to end on a clean tree, and the check of each rule it fixes held after.                 |
| `[STALE]`   | The how-to is still wanted, but a command, file, or field it names changed. The fix goes to the how-to.             |
| `[RETIRED]` | The how-to is withdrawn: its task no longer exists, or another how-to replaces it. Delete the text and keep the ID. |

To read the full text of every live how-to on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                           | Howtos | Full text                               |
| --------------------------- | ------------------------------------------------------------------------------------- | ------ | --------------------------------------- |
| [Live chains](#live-chains) | Tasks to sync live-chain addresses, regenerate copies, and update pinned fork blocks. | 3      | [live-chains.md](groups/live-chains.md) |

## Live chains

| ID                                        | How-to                                              | Short how-to                                                                                                                                     | Fixes                  |
| ----------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| [LIVEH-01](entries/LIVEH-01.md) `[DRAFT]` | Sync fhevm-chains.config.json and regenerate copies | To catch up with the protocol registry or undo a hand edit of fhevm-chains.config.json (LIVER-01.1, LIVER-01.3).                                 | LIVER-01.1, LIVER-01.3 |
| [LIVEH-02](entries/LIVEH-02.md) `[DRAFT]` | Regenerate deployed-address copies                  | To rebuild common-vendored/src/fhevm-chains.ts, StdFhevmChains.sol, and DevnetChains.sol from fhevm-chains.config.json (LIVER-02.1, LIVER-02.2). | LIVER-02.1, LIVER-02.2 |
| [LIVEH-03](entries/LIVEH-03.md) `[DRAFT]` | Raise a pinned forge-fhevm-std fork block           | To raise a pinned block in ALL_TESTS.json that is earlier than its chain's seededAtBlock (LIVER-03.3).                                           | LIVER-03.3             |

<!-- END GENERATED INDEX -->
