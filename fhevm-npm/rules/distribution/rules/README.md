---
kind: rules
prefix: DIST
groups:
  Declaration: Read these rules before you change `distribution`, `consumerTests` or `previous` in `npm-manifest.json`, or a publish job.
  Destinations: Read these rules before you publish a release, or change what a release puts on npm or Soldeer.
  Git mirror: Read these rules before you write to a Git destination, or change how the mirror builds a commit.
---

# Distribution rules

Where each published payload goes, what each destination must hold, and how the Git copies are written. The terms are
in [definitions/](../definitions/README.md), `DISTD-<NN>`, and the release in the Versioning book, VERSD-04.

## Rule tags until `make ci` runs these checks

A rule is `HOLD` when `./fhevm-npm-cli check --rule <ID>` exits 0 on the repository and its `issues` field names no
open issue. Otherwise it is `GAP`, and its `issues` field names the issues that close the gap.

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `DISTR-`.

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

| Group                         | Description                                                                                                                | Rules | Full text                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----- | ----------------------------------------- |
| [Declaration](#declaration)   | Read these rules before you change `distribution`, `consumerTests` or `previous` in `npm-manifest.json`, or a publish job. | 6     | [declaration.md](groups/declaration.md)   |
| [Destinations](#destinations) | Read these rules before you publish a release, or change what a release puts on npm or Soldeer.                            | 4     | [destinations.md](groups/destinations.md) |
| [Git mirror](#git-mirror)     | Read these rules before you write to a Git destination, or change how the mirror builds a commit.                          | 2     | [git-mirror.md](groups/git-mirror.md)     |

## Declaration

| ID                                       | Short rule                                                                                                                                                      | Old number | Issues |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| [DISTR-01](entries/DISTR-01.md) `[HOLD]` | `distribution`, `consumerTests` and `previous` have the shape the schema states: which destinations, which fields each needs, and `null` written for "not yet". |            |        |
| [DISTR-02](entries/DISTR-02.md) `[HOLD]` | A copy of the previous generation is never distributed; every other published entry is.                                                                         |            |        |
| [DISTR-03](entries/DISTR-03.md) `[HOLD]` | A render resolves outside fhevm-mocks: no `file:` link with `tree` or Soldeer; with `rendered`, each `file:` target is npm-published.                           |            |        |
| [DISTR-04](entries/DISTR-04.md) `[HOLD]` | No two distribution entries name the same `git.repository`.                                                                                                     |            |        |
| [DISTR-05](entries/DISTR-05.md) `[HOLD]` | An npm-published entry's `package.json` does not set `private`.                                                                                                 |            |        |
| [DISTR-06](entries/DISTR-06.md) `[HOLD]` | Every job that publishes to npmjs.com or pushes to soldeer.xyz needs a job of its own, with no credential, that runs the publish guard on that destination.     |            |        |

## Destinations

| ID                                       | Short rule                                                                                                                 | Old number | Issues |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ |
| [DISTR-07](entries/DISTR-07.md) `[HOLD]` | An npm-published entry with a `tree` Git copy or a Soldeer copy puts the same files, with the same bytes, on npm as there. |            |        |
| [DISTR-08](entries/DISTR-08.md) `[HOLD]` | Every destination a distribution entry declares exists as soon as it is declared.                                          |            |        |
| [DISTR-09](entries/DISTR-09.md) `[HOLD]` | npm holds every release from `npm.since`, each equal to its render.                                                        |            |        |
| [DISTR-10](entries/DISTR-10.md) `[HOLD]` | Soldeer holds every release from `soldeer.since`, each equal to its render, and npm holds each of them.                    |            |        |

## Git mirror

| ID                                      | Short rule                                                                                                                                             | Old number | Issues   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------- |
| [DISTR-11](entries/DISTR-11.md) `[GAP]` | Git holds every release from `git.history.since` on its layout; a tag never moves, `main` only moves forward, and the mirror writes only its own refs. |            | DISTI-07 |
| [DISTR-12](entries/DISTR-12.md) `[GAP]` | A two-way destination: push only in sync or ahead, the base invariant holds, an import refuses an owned value, and destination-only files stay theirs. |            | DISTI-08 |

<!-- END GENERATED INDEX -->
