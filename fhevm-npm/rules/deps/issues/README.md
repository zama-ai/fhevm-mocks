---
kind: issues
prefix: DEPS
groups:
  Dependencies: Open gaps in dependency checks.
---

# Dependencies issues

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DEPSI-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                         | Description                     | Issues | Full text                                 |
| ----------------------------- | ------------------------------- | ------ | ----------------------------------------- |
| [Dependencies](#dependencies) | Open gaps in dependency checks. | 10     | [dependencies.md](groups/dependencies.md) |

## Dependencies

| ID                                          | Issue                                                                                    | Short issue                                                                                                                                                                       | Old number |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [DEPSI-01](entries/DEPSI-01.md) `[TODO]`    | DEPSR-01.1 does not catch an npm alias naming a workspace member                         | DEPSR-01.1 (`DEPSR-01.1.cel`) checks declared dependency keys only, letting `"alias": "npm:<member>@..."` pass.                                                                   |            |
| [DEPSI-02](entries/DEPSI-02.md) `[TODO]`    | Outside consumer link check covers only the registered candidate                         | DEPSR-01.3 has no offline check for non-candidate workspace payloads named by version in standalone consumers.                                                                    |            |
| [DEPSI-03](entries/DEPSI-03.md) `[TODO]`    | No check verifies foundry.toml#libs lists hoisted node_modules                           | DEPSR-02.2 has no automated check ensuring `foundry.toml#libs` includes the installation root `node_modules`.                                                                     |            |
| [DEPSI-04](entries/DEPSI-04.md) `[TODO]`    | No script scans published package sources for -dev package imports                       | DEPSR-02.3 has no automated source scan; only Prettier and ESLint configs are scanned by TOOLR-04.3.                                                                              |            |
| [DEPSI-05](entries/DEPSI-05.md) `[RETIRED]` | Pinned dependency check does not enforce role-alias ownership on current generation      | No longer used.                                                                                                                                                                   |            |
| [DEPSI-06](entries/DEPSI-06.md) `[TODO]`    | Root pin check does not require shared deps at root or check cluster roots               | DEPSR-04.1 (`validatePrivateRootPins`) skips cluster roots and does not fail if a shared pin is deleted from the TOPOD-01 workspace root's `package.json`.                        |            |
| [DEPSI-07](entries/DEPSI-07.md) `[TODO]`    | Shared helper script-only use of an exact root pin conflicts on placement                | DEPSR-04.1 (`validatePrivateRootPins`) asks a shared helper for `dependencies` even when only a script uses an exact root pin, conflicting with `DEPSR-02.1` (`devDependencies`). |            |
| [DEPSI-08](entries/DEPSI-08.md) `[TODO]`    | Published floor check does not verify that used exact root pins are declared             | DEPSR-04.3 (`DEPSR-04.3.cel`) checks declared `dependencies`/`peerDependencies` floors only, not whether a published package declares every exact root pin its sources import.    |            |
| [DEPSI-09](entries/DEPSI-09.md) `[TODO]`    | No check binds distinct major framework dependency groups to distinct installation roots | DEPSR-05.1 (`validateDependencyGroupPlacement`) does not verify that distinct framework major groups use separate TOPOD-04 installation roots.                                    |            |
| [DEPSI-10](entries/DEPSI-10.md) `[TODO]`    | Sibling range check does not bound standalone consumers inside published peer ranges     | DEPSR-05.2 (`validateSiblingRanges`) compares TOPOD-13 private development packages only and does not check TOPOD-11 standalone consumers against published peer ranges.          |            |

<!-- END GENERATED INDEX -->
