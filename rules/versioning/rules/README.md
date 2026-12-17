---
kind: rules
prefix: VERS
groups:
  Versioning: Read these rules before you change versions.json, a version a package carries, a rendered range, or version apply.
---

# Versioning rules

Where the version of each published package is decided, which files copy it, the range a rendered package gives a
linked payload, and why a version never goes back. The terms are in [definitions/](../definitions/README.md),
`VERSD-<NN>`.

## Rule tags until `make ci` runs these checks

`./fhevm-npm-cli check --rule` does not decide these rules yet: the scripts in [checks/](../checks/) run by hand, from
the validator's repository. That gap holds for every rule, so the rule tag leaves it out. A rule is `HOLD` when its
script exits 0 on the repository and its `issues` field names no open issue. Otherwise the tags of
`.claude/skills/reg-rules/TAGS.json` apply as written.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `VERSR-`.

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

| Group                     | Description                                                                                                        | Rules | Full text                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----- | ------------------------------------- |
| [Versioning](#versioning) | Read these rules before you change versions.json, a version a package carries, a rendered range, or version apply. | 4     | [versioning.md](groups/versioning.md) |

## Versioning

| ID                                       | Short rule                                                                                                                                              | Old number | Issues             |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------ |
| [VERSR-01](entries/VERSR-01.md) `[GAP]`  | `versions.json` gives each published package one canonical SemVer central version, in manifest order, on its generation's line.                         |            | VERSI-01, VERSI-04 |
| [VERSR-02](entries/VERSR-02.md) `[GAP]`  | Each derived version of a published package (`package.json`, lockfiles, version files, consumer pins, a Hardhat 2 constant) equals its central version. |            | VERSI-02           |
| [VERSR-03](entries/VERSR-03.md) `[GAP]`  | In a rendered payload, each `file:` link to another payload becomes the rendered range of the payload the link resolves to by folder.                   |            | VERSI-03           |
| [VERSR-04](entries/VERSR-04.md) `[HOLD]` | A central version is never below the highest release of its package on the same `X.Y` line.                                                             |            |                    |

<!-- END GENERATED INDEX -->
