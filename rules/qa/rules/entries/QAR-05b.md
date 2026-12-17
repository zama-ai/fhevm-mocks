---
id: QAR-05b
tag: VIOLATED
group: Before and after publishing
title: A stray tag is detected the day it appears
short: An automated check lists the tags of the repository and of each Git destination, and fails on any tag that is not a release of the expected form, on a release branch, with the version it names, unless the tag is on the list of known exceptions.
check: missing
evidence:
  - '`git ls-remote --tags origin` shows `v0.140` on 22e341a, the commit of `v0.14.0`, with no GitHub release, and no check reported it. Fix: add the check; the owner decides whether `v0.140` becomes a known exception or is deleted with a bypass.'
---

A tag cannot be deleted or moved in the repositories of the organisation, so a tag pushed by mistake stays. It is
harmless only while nothing reads it. A tool that picks the latest version by sorting tags, a dependency bot, or a
user who installs from git can take a stray tag for a release. The sooner it is found, the fewer tools have seen it.

QAR-05a checks the one tag of a release. This rule watches every tag, all the time.

## What the rule asks

- **A check.** A script of the repository lists the remote tags of `zama-ai/fhevm-mocks` and of each `git`
  destination. On a destination, its tags are judged as [DISTR-11.1](../../../distribution/rules/entries/DISTR-11.md) says: a prerelease tag is a finding,
  and a tag that is not a release from `git.history.since` is not the mirror's.
- **What a valid tag is.** Its name is `vX.Y.Z` or `vX.Y.Z-N`. It points to a commit on a release branch of its line.
  At that commit, the version of the release set is the version in the name. A final release tag has a GitHub release
  of the same name.
- **Known exceptions.** One data file lists the tags that break these rules and stay, each with its reason, such as an
  old tag from before the current layout, or a typo that cannot be deleted. Only the owner adds an entry.
- **What it reports.** For each tag that is neither valid nor a known exception: its name, its commit, and which rule
  it breaks. It fails on such a tag, and on an exception that matches no tag any more.
- **When it runs.** On a schedule, so that a stray tag is found within a day; before every publish, to start from a
  clean list; and after every publish, to prove that the release added exactly its own tag (QAR-05a).

## Do

- **Do** report a stray tag to the owner the day it appears, with the tools that read tags that could be affected.
- **Do** keep the known exceptions short, each with the reason it cannot be fixed.

## Don't

- **Don't** delete or move a tag to fix it: the organisation forbids it, and a bypass is the owner's decision.
- **Don't** add a new tag to the known exceptions to make the check pass without the owner's decision.
