---
kind: rules
prefix: LIVE
groups:
  Live chains: Read these rules before you change fhevm-chains.config.json, any deployed-address copy, fhetest-deployments.json, or pinned fork blocks.
---

# Live chains rules

What the workspace states about live chains, where each statement comes from, and how it is proved offline or on
chain. The terms are in [definitions/](../definitions/README.md), `LIVED-<NN>`.

## Rule tags

A rule is `HOLD` when `./fhevm-npm-cli check --rule LIVER-<NN> --root .` exits 0 on the repository and its `issues`
field names no open issue. Otherwise the tags of `.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `LIVER-`.

| Rule tag     | Meaning                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed, or it relies on a definition or fact that went stale. The fix goes to the rule text. |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.                                                           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                                                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                                                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check.                                                 |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                       | Description                                                                                                                              | Rules | Full text                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------------- |
| [Live chains](#live-chains) | Read these rules before you change fhevm-chains.config.json, any deployed-address copy, fhetest-deployments.json, or pinned fork blocks. | 5     | [live-chains.md](groups/live-chains.md) |

## Live chains

| ID                                       | Short rule                                                                                                                                                                                                        | Old number | Issues                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------- |
| [LIVER-01](entries/LIVER-01.md) `[HOLD]` | `fhevm-chains.config.json` matches the protocol registry `main` head, has unique host chain IDs per group, and is never edited by hand.                                                                           |            |                              |
| [LIVER-02](entries/LIVER-02.md) `[GAP]`  | Every deployed-address copy equals `fhevm-chains.config.json`, keeps `devnet` out of `StdFhevmChains.sol`, and takes aliases and default RPC URLs only from `forge-std`.                                          |            | LIVEI-02, LIVEI-03, LIVEI-06 |
| [LIVER-03](entries/LIVER-03.md) `[GAP]`  | Each FHETest deployment is seeded at or after its deploy block, matches `fhevm-chains.config.json`, holds every pinned `forge-fhevm-std` fork block at or after its seed block, and equals `FHETestFixtures.sol`. |            | LIVEI-04                     |
| [LIVER-04](entries/LIVER-04.md) `[HOLD]` | On chain, each FHETest deployment has no code before `deployedAtBlock`, code at it, missing seeded values before `seededAtBlock`, all seeded values at it, and matching `CONTRACT_NAME()`.                        |            |                              |
| [LIVER-05](entries/LIVER-05.md) `[HOLD]` | On each live host chain, every host contract in `fhevm-chains.config.json` answers `getVersion()` with the exact version its vendored source declares in the current generation of `host-contracts-cleartext`.    |            |                              |

<!-- END GENERATED INDEX -->
