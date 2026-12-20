---
kind: rules
prefix: TOOL
groups:
  Tooling: TypeScript, Foundry, package scripts, Prettier, ESLint, Solhint ban, and test node ports.
---

# Tooling rules

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOOLR-`.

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

| Group               | Description                                                                               | Rules | Full text                       |
| ------------------- | ----------------------------------------------------------------------------------------- | ----- | ------------------------------- |
| [Tooling](#tooling) | TypeScript, Foundry, package scripts, Prettier, ESLint, Solhint ban, and test node ports. | 6     | [tooling.md](groups/tooling.md) |

## Tooling

| ID                                       | Short rule                                                                                                                                                                                   | Old number | Issues             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------ |
| [TOOLR-01](entries/TOOLR-01.md) `[GAP]`  | Every literal local path in an owned `tsconfig*.json` exists, and every `tsc` invocation targeting a solution-style tsconfig uses build mode (`tsc -b`).                                     |            | TOOLI-02           |
| [TOOLR-02](entries/TOOLR-02.md) `[GAP]`  | Foundry uses one version pin in `npm-manifest.json`, Solidity-owning packages expose `forge:*` scripts, and every non-published Foundry project follows `foundry.base.toml` formatting.      |            | TOOLI-04           |
| [TOOLR-03](entries/TOOLR-03.md) `[GAP]`  | Private development packages expose common hygiene, `compile`/`build`, generator round-trip, and derived `clean` scripts.                                                                    |            | TOOLI-06, TOOLI-07 |
| [TOOLR-04](entries/TOOLR-04.md) `[HOLD]` | Prettier excludes Solidity and re-exports `prettier.base.mjs`, portable configs stay self-contained, and ESLint uses base policy, shared layout modules, and per-package `eslint.config.js`. |            |                    |
| [TOOLR-05](entries/TOOLR-05.md) `[HOLD]` | No file in the workspace configures, declares, installs, or names any tool listed in `npm-manifest.json#tooling.forbiddenTools`.                                                             |            |                    |
| [TOOLR-06](entries/TOOLR-06.md) `[GAP]`  | Every local test node port is allocated in the TOOLD-04 test port registry, with non-overlapping ranges and exact source parity.                                                             |            | TOOLI-10           |

<!-- END GENERATED INDEX -->
