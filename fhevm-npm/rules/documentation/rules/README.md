---
kind: rules
prefix: DOCS
groups:
  Docs: Docs folder structure, tested blocks, generated artifacts, prose standard, and publish gate.
---

# Docs rules

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DOCSR-`.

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

| Group         | Description                                                                                  | Rules | Full text                 |
| ------------- | -------------------------------------------------------------------------------------------- | ----- | ------------------------- |
| [Docs](#docs) | Docs folder structure, tested blocks, generated artifacts, prose standard, and publish gate. | 4     | [docs.md](groups/docs.md) |

## Docs

| ID                                      | Short rule                                                                                                                                                                                           | Old number | Issues                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------- |
| [DOCSR-01](entries/DOCSR-01.md) `[GAP]` | Docs folders sit next to a published `pkg/` and stay ignored by Prettier/ESLint, `SUMMARY.md` lists every page in seven ordered sections, and `export-map.json` maps every page and reference group. |            | DOCSI-01, DOCSI-02           |
| [DOCSR-02](entries/DOCSR-02.md) `[GAP]` | Installation pages run as written, and quickstart, tutorial, and guide pages quote tested code from listed sources run by test lanes.                                                                |            | DOCSI-03, DOCSI-04           |
| [DOCSR-03](entries/DOCSR-03.md) `[GAP]` | Versions, quoted revert messages, product READMEs, and `@fhevm/forge` error pages are derived from code and config rather than written by hand.                                                      |            | DOCSI-05, DOCSI-06, DOCSI-07 |
| [DOCSR-04](entries/DOCSR-04.md) `[GAP]` | Reference prose is site-agnostic, product docs follow the owner writing standard, doc sites stay isolated from workspace builds, and docs pass validation before npm publish.                        |            | DOCSI-08, DOCSI-09, DOCSI-10 |

<!-- END GENERATED INDEX -->
