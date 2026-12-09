---
id: QAR-01
tag: VIOLATED
group: Before and after publishing
title: Known downstream projects pass, or each break has a migration note
short: Before and after every publish, the test suites of each known downstream project pass on the release, or each failure is an intended change with a migration note that says exactly what the project changes.
check: missing
evidence:
  - '`Makefile:340` (`publish-rehearse`) and `.github/workflows/sdk-cleartext-publish-release.yml:50` run no suite of a downstream project. Fix: add a check that runs them on the candidate and on the published version.'
---

A downstream project is a project outside this repository that tests or builds with one of its packages, and that the
owner lists as known, such as confidential-defi. A release that breaks one of them without telling it fails its first
users. A change is acceptable only when the project knows, before it upgrades, exactly what to change.

## What the rule asks

- Before the publish, the suites of each known downstream project run on the release candidate: its own test
  commands, every build profile, and its fork tests when it has them.
- After the publish, the same suites run again on what users install: the published package, mirror tag, or Soldeer
  version that the project uses, from a clean dependency folder.
- Each failure is classified. A regression is fixed before the publish. An intended change goes into the changelog with
  the code before and after, and into a migration note for the project.
- The migration note gives, for each change: the file and the line of the project, the code before and after, the
  reason, and the dependency line and the remapping or import to use. A private file that the project imports is named,
  with its public replacement, or with the plan if it has none.
- The release waits until every suite passes, with the migration note applied when one exists.

## Do

- **Do** keep the list of known downstream projects, with how each one installs the package and runs its suites.
- **Do** run the suites in a local clone, with the dependency moved to the candidate. Change nothing else in the clone
  than the migration note says.
- **Do** run the suites again after the publish, against the published artefact, not the candidate.
- **Do** send the migration note before the project upgrades. The owner decides how: a message or a pull request.
- **Do** add a new downstream project to the list as soon as it adopts a package.

## Don't

- **Don't** publish while a known downstream project fails with no migration note: its next upgrade breaks with no
  explanation.
- **Don't** count a migration note as written until the suites pass with it applied: a note that has not been tried
  can be wrong.
- **Don't** push to a downstream repository, or open a pull request there, without the owner's approval: it belongs to
  another team.
