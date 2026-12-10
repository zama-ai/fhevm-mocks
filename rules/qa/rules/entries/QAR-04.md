---
id: QAR-04
tag: GAP
group: Before publishing
title: Every change that users see is documented before the publish
short: Before every publish, each difference between what users received in the previous release and what this release ships is in the changelog, and in the reference, the guides, and the README that describe it, with the code before and after for each change that breaks a user.
check: missing
evidence:
  - 'Gap, no check: nothing compares what a release ships with the changelog and the docs. The changelog missed three stable versions, and the reference missed the `kmsGeneration` revert of `setFhevmChain`, from 0.14.0 until 2026-12-10. Fix: a check that lists the public elements and reverts of the candidate against the previous release, and fails on each one that the changelog does not name.'
---

Users learn what changed from the changelog, the reference, the guides, and the README of each package. A change
that none of them mentions reaches users as a surprise, and a break with no before and after leaves them to guess
the fix.

## What the rule asks

- The list of changes comes from what users receive, not from the git history alone: the published artefacts of the
  previous release, compared with the artefacts of the candidate. Build output, rewritten manifests, and generated
  files count.
- Each change that a user can see is in the changelog of its package: an addition, a removal, a new revert, a raised
  dependency floor, a changed default.
- Each change that breaks a user has the code before and after, and the edit the user makes.
- The reference, the guides, and the README describe the new behaviour, including behaviour that changed without a
  change of signature.
- The documentation is checked last, after every other change of the release, and checked again until a full pass
  finds nothing missing.

## Do

- **Do** compare the packed artefacts of the candidate with the published artefacts of the previous release.
- **Do** list each removed public element as a break, even when the removal is intended.
- **Do** check the versions shown in each README and guide against the versions the release ships.
- **Do** draft the release notes of the GitHub release from the changelogs, as QAR-04a says.

## Don't

- **Don't** take the absence of a signature change as proof that the documentation is right: a new revert or a new
  default changes behaviour with the same signature.
- **Don't** write the documentation before the code of the release is final: it drifts with each later change.
