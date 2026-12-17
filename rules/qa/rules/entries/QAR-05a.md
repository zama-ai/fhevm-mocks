---
id: QAR-05a
tag: VIOLATED
group: After publishing
title: The release tag and its GitHub release are correct
short: After every publish, the repository has exactly one new tag for the release, named after the version, on the commit that the provenance of every published package names, on the release branch, with a GitHub release of the same name whose flags match the version; no other tag appears.
check: missing
evidence:
  - '`gh release view v0.14.0` shows `targetCommitish: release/0.14.x`, a branch name: the tag went on whatever the tip was when the release was created. Fix: create the next release with the commit of the provenance as its target.'
---

A user installs a Git destination or a source by its tag, and tools pick the latest release by its tag. A tag is permanent in
the repositories of the organisation: once pushed, it can be neither moved nor deleted. A tag on the wrong commit, or
under the wrong name, stays wrong for good, so it is checked before it is created and again after.

QAR-05 says that the tags come last, after the user checks. QAR-07a says that the tag carries the same string as the
version. This rule gathers what makes the tag itself correct.

## What the rule asks

Before the tag is created:

- **The name.** `v` followed by the version of the release set, exactly: `vX.Y.Z`, or `vX.Y.Z-N` for a pre-release. No
  other form.
- **The commit.** The commit that the provenance of every published package names, the same for all of them. It is on
  the release branch of the line, and it is the commit that the checks of QAR-03 ran on.
- **The command.** The release is created with that commit as its explicit target, never with a branch name.

After the tag is created:

- **One tag.** The repository has exactly one new tag since the previous release, and it is this one. The stray-tag
  check of QAR-05b proves it.
- **The GitHub release.** It exists, its name is the tag, its notes are the approved notes (QAR-04a), and its flags
  match the version: a pre-release is marked as one; a final release is marked as the latest only when its version is
  the highest of every line, so that a patch of an older line never takes the place of the newest line.
- **Each Git destination.** The tag of the same name on each `git` destination is on the commit the
  [DISTD-09](../../../distribution/definitions/entries/DISTD-09.md) layout names: the mirror commit, or the merge commit of its pull request
  ([DISTR-11.2](../../../distribution/rules/entries/DISTR-11.md), QAR-10).

## Do

- **Do** print the exact tag command, with its target commit, for the owner to run, and check the name and the commit
  against the version and the provenance before the owner runs it.
- **Do** list the remote tags after the publish, and compare them with the list before it.

## Don't

- **Don't** create a release from a branch name: the tag lands on the tip of the moment, which may not be the commit
  that was published.
- **Don't** create or push a tag from a script step that the owner did not ask for: a tag is a release decision, and
  it is permanent.
- **Don't** mark a patch of an older line as the latest release.
