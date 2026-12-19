---
kind: issues
prefix: TOOL
groups:
  Tooling: Open gaps in tooling checks.
---

# Tooling issues

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `TOOLI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group               | Description                  | Issues | Full text                       |
| ------------------- | ---------------------------- | ------ | ------------------------------- |
| [Tooling](#tooling) | Open gaps in tooling checks. | 10     | [tooling.md](groups/tooling.md) |

## Tooling

| ID                                          | Issue                                                                                   | Short issue                                                                                                                                         | Old number |
| ------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [TOOLI-01](entries/TOOLI-01.md) `[RETIRED]` | ownedTsconfigs skips non-member cluster roots and root subfolders                       | No longer used.                                                                                                                                     |            |
| [TOOLI-02](entries/TOOLI-02.md) `[TODO]`    | inspectTscMode misses valued flags, extends inheritance, and non-package scripts        | TOOLR-01.2 (`inspectTscMode`) skips bare `tsc` with valued flags, ignores `extends` inheritance, and only reads inventoried `package.json` scripts. |            |
| [TOOLI-03](entries/TOOLI-03.md) `[RETIRED]` | Release workflow duplicates Foundry version outside TOOLR-02 check                      | No longer used.                                                                                                                                     |            |
| [TOOLI-04](entries/TOOLI-04.md) `[TODO]`    | extendsSharedFoundryConfig uses a line regex and skips subfolder foundry.toml           | TOOLR-02.3 (`extendsSharedFoundryConfig`) rejects valid TOML table `extends` and spaced headers, and skips `foundry.toml` in subfolders.            |            |
| [TOOLI-05](entries/TOOLI-05.md) `[RETIRED]` | Hygiene script check verifies non-emptiness only for fmt and fmt:check                  | No longer used.                                                                                                                                     |            |
| [TOOLI-06](entries/TOOLI-06.md) `[TODO]`    | No script check verifies that compile writes only gitignored output                     | TOOLR-03.2 has no automated check ensuring `compile` never rewrites a git-tracked file.                                                             |            |
| [TOOLI-07](entries/TOOLI-07.md) `[TODO]`    | cleanRemoves requires literal export paths and ignores non-manifest generator outputs   | TOOLR-03.3 (`cleanRemoves`) rejects parent-directory removals and ignores generator outputs outside `export.manifest.json`.                         |            |
| [TOOLI-08](entries/TOOLI-08.md) `[RETIRED]` | prettierTargetsSolidity does not follow npm run references or inspect prettier.base.mjs | No longer used.                                                                                                                                     |            |
| [TOOLI-09](entries/TOOLI-09.md) `[RETIRED]` | withoutComments rejects trailing inline comments on Prettier re-export lines            | No longer used.                                                                                                                                     |            |
| [TOOLI-10](entries/TOOLI-10.md) `[TODO]`    | inspectTestPorts does not scan Makefile, scripts/, or non-generation package tests      | TOOLR-06 (`inspectTestPorts`) scans only live-generation `test/**/*.ts` files and `foundry/forge-fhevm-std/package.json` scripts.                   |            |

<!-- END GENERATED INDEX -->
