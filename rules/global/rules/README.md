---
kind: rules
prefix: ''
---

# Global rules

Rules that apply to every package of the repository.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `R-`.

| Rule tag     | Meaning                                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[HOLD]`     | The text is accurate, and the code follows it. Nothing needs a fix.                                                                                                                   |
| `[STALE]`    | The rule is still wanted, but its text names files, symbols, commands, or versions that changed, or it relies on a definition or fact that went stale. The fix goes to the rule text. |
| `[RETIRED]`  | The rule is withdrawn: what it governs no longer exists, or another rule replaces it. Delete the rule text and keep the ID.                                                           |
| `[VIOLATED]` | The text is accurate and still wanted, but the code does not follow it. The fix goes to the code.                                                                                     |
| `[CONFLICT]` | The rule contradicts or repeats another rule. The fix is a decision, then one rule changes or merges.                                                                                 |
| `[GAP]`      | The rule is wanted and the repository follows it today, but no check, or only a weaker check, enforces it. The fix goes to the check.                                                 |

To read the full text of every live rule on one page, open [groups/all.md](groups/all.md).

| ID                                   | Rule                                                                        | Short rule                                                                                                                                                                                                            | Old number | Check      | Issues           |
| ------------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- | ---------------- |
| [R-01](entries/R-01.md) `[VIOLATED]` | Public text never cites a rule                                              | Public text never refers to a rule.                                                                                                                                                                                   |            | missing    | I-18, I-124      |
| [R-02](entries/R-02.md) `[HOLD]`     | Never edit a generated file                                                 | Edit the source of a generated file, never the file itself.                                                                                                                                                           |            | missing    | I-01, I-14, I-18 |
| [R-03](entries/R-03.md) `[HOLD]`     | Never write into a generated directory                                      | Never write into a directory that a generator owns, by hand or from another generator.                                                                                                                                |            | missing    | I-14, I-18       |
| [R-04](entries/R-04.md) `[HOLD]`     | The previous generation is frozen                                           | Change the previous generation on its release branch; in place, only in a file its origin lists in `differs`.                                                                                                         |            | missing    | I-14, I-18       |
| [R-05](entries/R-05.md) `[GAP]`      | Name a generation by its place                                              | Internal text names a generation by its place, never by its number.                                                                                                                                                   |            | missing    | I-18             |
| [R-06](entries/R-06.md) `[GAP]`      | Register definitions with the skill                                         | A registered definition wins over every loose definition of the same term.                                                                                                                                            |            | missing    | I-18             |
| [R-07](entries/R-07.md) `[HOLD]`     | Every relative Markdown link resolves                                       | Every relative link in a Markdown file that git does not ignore points at a file or folder that exists.                                                                                                               |            | script     | I-132            |
| [R-08](entries/R-08.md) `[HOLD]`     | Reproduce a serious issue before you fix it                                 | Never fix a serious issue or a new unexpected failure before a test reproduces it and fails.                                                                                                                          |            | impossible |                  |
| [R-09](entries/R-09.md) `[GAP]`      | A docs folder holds skills and pages, and only the doc tools read the pages | A published package may have a docs/ folder next to its pkg/, which holds a skills/ folder that no tool of the workspace reads and, for a product of NR-99, the pages that only the doc checks and the doc site read. |            | script     |                  |
| [R-10](entries/R-10.md) `[GAP]`      | List every environment variable                                             | The repository reads or sets no environment variable that npm-manifest.json does not list.                                                                                                                            |            | script     |                  |
| [R-11](entries/R-11.md) `[HOLD]`     | Commit published code apart, then its tests                                 | A change to published code goes in commits that hold only published code, and the next commit holds its tests, unless that is not possible.                                                                           |            | ignored    |                  |
| [R-12](entries/R-12.md) `[HOLD]`     | Commit the doc of each published product apart                              | The doc of a published package goes in commits that hold only the doc of that one package, after the commits of its code and its tests, unless that is not possible.                                                  |            | ignored    |                  |
| [R-13](entries/R-13.md) `[GAP]`      | A new version brings its doc up to date, and a doc changes alone            | A new version of a published package comes with its doc brought up to date, a fix to the doc needs no new version, and no check ties the two both ways.                                                               |            | missing    | I-133            |

<!-- END GENERATED INDEX -->
