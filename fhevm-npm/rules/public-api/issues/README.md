---
kind: issues
prefix: PUBAPI
next-id: 3
groups:
  Public API: Open gaps in public API checks.
---

# Public API issues

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `PUBAPII-`.

| Issue tag    | Meaning                                                                                                               |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `[QUESTION]` | The issue waits for a decision from the owner. The text says what each answer changes.                                |
| `[TODO]`     | The decision is made, or none is needed. The text says what work is left.                                             |
| `[RETIRED]`  | The issue is closed: the work is done, or another issue replaces it. Keep the ID, and never give it to another issue. |

To read the full text of every live issue on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                     | Description                     | Issues | Full text                             |
| ------------------------- | ------------------------------- | ------ | ------------------------------------- |
| [Public API](#public-api) | Open gaps in public API checks. | 2      | [public-api.md](groups/public-api.md) |

## Public API

| ID                                           | Issue                                                                    | Severity | Short issue                                                                                                                 | Old number |
| -------------------------------------------- | ------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [PUBAPII-01](entries/PUBAPII-01.md) `[TODO]` | @fhevm/hardhat-plugin-v3 has no API reference or parity check            | high     | PUBAPIR-01.1 currently checks `@fhevm/forge` only; `@fhevm/hardhat-plugin-v3` has no reference or parity check yet.         |            |
| [PUBAPII-02](entries/PUBAPII-02.md) `[TODO]` | Example region check accepts non-test regions and string-literal matches | medium   | The PUBAPIR-02.1 check does not require `function test…(` in a region or strip string literals when matching the item name. |            |

<!-- END GENERATED INDEX -->
