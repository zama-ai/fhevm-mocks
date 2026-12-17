---
kind: rules
prefix: VEND
groups:
  Vendoring: Read these rules before you add, change or remove a vendored copy, move a pin, or edit a file under a copy.
---

# Vendoring rules

How the workspace declares the files it copies from a local folder or from an upstream repository, what those copies
must hold, and how they follow upstream. The terms are in [definitions/](../definitions/README.md), `VENDD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule` does not decide these rules yet: the scripts in [checks/](../checks/) run by hand, from
the validator's repository. That gap holds for every rule, so the rule tag leaves it out. A rule is `HOLD` when its
script exits 0 on the repository and its `issues` field names no open issue. Otherwise the tags of
`.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VENDR-`.

| Rule tag     | Meaning                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed. The fix goes to the rule text.       |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check. |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

## Groups

| Group                   | Description                                                                                                 | Rules | Full text                           |
| ----------------------- | ----------------------------------------------------------------------------------------------------------- | ----- | ----------------------------------- |
| [Vendoring](#vendoring) | Read these rules before you add, change or remove a vendored copy, move a pin, or edit a file under a copy. | 3     | [vendoring.md](groups/vendoring.md) |

## Vendoring

| ID                                       | Short rule                                                                                                                                                                                                                   | Old number | Issues                                                     |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------- |
| [VENDR-01](entries/VENDR-01.md) `[HOLD]` | A vendored copy is declared once, on its entry, with its kind's fields; a pinned copy records a digest, is restated only in `vendoredFrom`, and shares its generation's pin.                                                 |            |                                                            |
| [VENDR-02](entries/VENDR-02.md) `[GAP]`  | Each file of a local copy equals its expected content, and the folder digest of a pinned copy equals its recorded digest; a copy is never edited by hand.                                                                    |            | VENDI-09                                                   |
| [VENDR-03](entries/VENDR-03.md) `[GAP]`  | A pinned copy agrees with upstream at its pin: `from` and `exclude` exist, each deployed file equals `source` at its commit or an older one, the recorded digest is the implied one, and each upstream tag names its commit. |            | VENDI-09, VENDI-10, VENDI-11, VENDI-12, VENDI-13, VENDI-14 |

<!-- END GENERATED INDEX -->
