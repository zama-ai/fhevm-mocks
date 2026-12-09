---
kind: rules
prefix: QA
groups:
  Before publishing: Read these rules before you publish a release, to check the release candidate.
  After publishing: Read these rules after a publish, to check what users receive.
  Before and after publishing: Read these rules at both ends of a release, because they apply to the candidate and to the published version.
---

# QA rules

Whoever prepares, publishes, or checks a release of the packages of this repository follows these rules, and the
release skill applies them. They hold for every release, on every release line.

A release here is every artefact that users install: the npm packages, the mirror repositories, the Soldeer packages,
and the git tags and GitHub releases. The package rule books say how each package is built. These rules say what must
be true before and after it reaches users.

Top priority, checked first: QAR-01 (downstream projects), QAR-02 (live stacks), QAR-12 (the local host files
regenerate with no drift), QAR-13 (no drift between upstream vendored sources and what is published), and QAR-14 (every published file is
reviewed as public).

<!-- BEGIN GENERATED INDEX. Edit the entry files, then run generate-index.mjs. -->

The IDs in this file start with `QAR-`.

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

| Group                                                       | Description                                                                                                   | Rules | Full text                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------- |
| [Before publishing](#before-publishing)                     | Read these rules before you publish a release, to check the release candidate.                                | 11    | [before-publishing.md](groups/before-publishing.md)                     |
| [After publishing](#after-publishing)                       | Read these rules after a publish, to check what users receive.                                                | 3     | [after-publishing.md](groups/after-publishing.md)                       |
| [Before and after publishing](#before-and-after-publishing) | Read these rules at both ends of a release, because they apply to the candidate and to the published version. | 6     | [before-and-after-publishing.md](groups/before-and-after-publishing.md) |

## Before publishing

| ID                                         | Rule                                                          | Short rule                                                                                                                                                                                                                                                                                     | Old number | Check   | Issues |
| ------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------- | ------ |
| [QAR-02](entries/QAR-02.md) `[VIOLATED]`   | The live stacks match the stack the release expects           | Before every publish, each live protocol stack of the chain table that the release ships matches the stack the release expects, or each difference is a listed deviation with its reason, and the upstream release branch of the line has no change since the last check that nobody reviewed. |            | missing |        |
| [QAR-03](entries/QAR-03.md) `[GAP]`        | Publish the commit that was tested                            | A release is published from one commit on which every suite, the rehearsal, and the dry run passed, and the release branch does not move between those runs and the publish.                                                                                                                   |            | missing |        |
| [QAR-04](entries/QAR-04.md) `[VIOLATED]`   | Every change that users see is documented before the publish  | Before every publish, each difference between what users received in the previous release and what this release ships is in the changelog, and in the reference, the guides, and the README that describe it, with the code before and after for each change that breaks a user.               |            | missing |        |
| [QAR-06](entries/QAR-06.md) `[GAP]`        | A change to the public surface is the owner's decision        | Before every publish, each public element that the release adds, removes, or changes is compared with the previous release, and each removal or break in a patch release ships only with the owner's recorded decision.                                                                        |            | missing |        |
| [QAR-07](entries/QAR-07.md) `[GAP]`        | One version, from one source, for the whole release set       | The release set is declared, every artefact of it takes its version from one source, and every manifest, lockfile, guide, and README shows that version before the publish.                                                                                                                    |            | missing |        |
| [QAR-07a](entries/QAR-07a.md) `[GAP]`      | The version bump is consistent everywhere the version appears | Before every publish, every place that carries the version of a released artefact shows the new version, every range between the artefacts of the release points at it, and the size of the bump matches the changes it ships.                                                                 |            | missing |        |
| [QAR-08](entries/QAR-08.md) `[VIOLATED]`   | Dependencies of the protocol line are at its newest release   | Before every publish, each dependency that belongs to the protocol line of the release is at the newest stable release of that line, or the owner has recorded why not.                                                                                                                        |            | missing |        |
| [QAR-09](entries/QAR-09.md) `[VIOLATED]`   | Every check that CI skips runs before the publish             | Before every publish, every check of the repository runs on the release candidate, including the checks that pull-request CI and the publish workflow leave out because they are slow or need the network or credentials.                                                                      |            | missing |        |
| [QAR-14](entries/QAR-14.md) `[GAP]`        | Every published file is reviewed as public before the publish | Before every publish, the exact list of files that each artefact ships is compared with what the package means to publish, and every file on it is reviewed as public text, comments and messages included, because everything a package ships is public.                                      |            | missing |        |
| [QAR-14a](entries/QAR-14a.md) `[GAP]`      | Every credential in a published file is traced and recorded   | Before every publish, every string in the shipped files that looks like a credential is found by a scan, traced to its source, and either recorded as public on purpose with its origin, or removed; a real secret stops the release and is revoked at once.                                   |            | missing |        |
| [QAR-14b](entries/QAR-14b.md) `[VIOLATED]` | The credential scan is an automated check                     | The scan of QAR-14a is a script of the repository that runs on every pull request and on the packed artefacts before every publish, reads its accepted exceptions from one data file, and fails on any credential that is not on that list.                                                    |            | missing |        |

## After publishing

| ID                                         | Rule                                                          | Short rule                                                                                                                                                                                                                                                                                   | Old number | Check   | Issues |
| ------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------- | ------ |
| [QAR-05](entries/QAR-05.md) `[VIOLATED]`   | Check the release as a user receives it                       | After every publish, each artefact is installed from its public source, with no credentials, into a fresh project that follows the README, and its provenance names the commit that the release tag then points to.                                                                          |            | missing |        |
| [QAR-05a](entries/QAR-05a.md) `[VIOLATED]` | The release tag and its GitHub release are correct            | After every publish, the repository has exactly one new tag for the release, named after the version, on the commit that the provenance of every published package names, on the release branch, with a GitHub release of the same name whose flags match the version; no other tag appears. |            | missing |        |
| [QAR-10](entries/QAR-10.md) `[VIOLATED]`   | Every channel carries the release, built from the same commit | After every publish, each channel that users install from, as the package registry, the mirror repositories, and the Solidity package index, carries the new version, with the same files built from the same commit.                                                                        |            | missing |        |

## Before and after publishing

| ID                                         | Rule                                                               | Short rule                                                                                                                                                                                                                                                                                                           | Old number | Check   | Issues |
| ------------------------------------------ | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------- | ------ |
| [QAR-01](entries/QAR-01.md) `[VIOLATED]`   | Known downstream projects pass, or each break has a migration note | Before and after every publish, the test suites of each known downstream project pass on the release, or each failure is an intended change with a migration note that says exactly what the project changes.                                                                                                        |            | missing |        |
| [QAR-04a](entries/QAR-04a.md) `[VIOLATED]` | The GitHub release notes are complete, public, and approved        | The notes of every GitHub release are drafted from the changelogs before the publish, cover every published artefact and every change that breaks a user, follow the rules of public text, are approved by the owner, and, after the publish, are exactly the approved draft.                                        |            | missing |        |
| [QAR-05b](entries/QAR-05b.md) `[VIOLATED]` | A stray tag is detected the day it appears                         | An automated check lists the tags of the repository and of each mirror, and fails on any tag that is not a release of the expected form, on a release branch, with the version it names, unless the tag is on the list of known exceptions.                                                                          |            | missing |        |
| [QAR-11](entries/QAR-11.md) `[VIOLATED]`   | The documentation reaches its final destination with the release   | The documentation of a release is prepared for its final public destination before the publish, and is there, current, after it; a page that still describes an older product is fixed or removed.                                                                                                                   |            | missing |        |
| [QAR-12](entries/QAR-12.md) `[GAP]`        | The local host files regenerate from scratch with no drift         | Before every publish, the local host files that the release ships, `LocalHost*.sol` above all, are deleted and regenerated from scratch, from a fresh clone with no build cache, and the result is byte for byte what is committed and, after the publish, what the published packages hold; no drift is acceptable. |            | missing |        |
| [QAR-13](entries/QAR-13.md) `[GAP]`        | No drift between upstream vendored sources and what is published   | Before every publish, each vendored copy is compared with its upstream at the commit it declares, file by file, and after the publish each copy inside the published artefacts is the same; no drift is acceptable.                                                                                                  |            | missing |        |

<!-- END GENERATED INDEX -->
