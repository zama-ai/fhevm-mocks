---
id: QAR-03
tag: GAP
group: Before publishing
title: Publish the commit that was tested
short: A release is published from one commit on which every suite, the rehearsal, and the dry run passed, and the release branch does not move between those runs and the publish.
check: missing
evidence:
  - 'Gap, no check: `.github/workflows/sdk-cleartext-tests.yml:11` runs on pull requests only, and `.github/workflows/sdk-cleartext-publish-package.yml:234` runs no tests, so nothing proves that the published commit passed the suites.'
---

The suites of a pull request test that pull request, not the commit that the release is built from. The nightly
suites and the live suites run on a schedule. A publish from a commit that no full run covered ships code that nobody
tested as a whole.

## What the rule asks

- The release candidate is one commit: the tip of the release branch after the last merge, version bump included.
- On that commit, before the publish: every suite passes, the scheduled and live suites included; every check of the
  repository passes, including those that the publish workflow skips; the rehearsal of the publish passes; and the
  publish workflow passes in dry-run mode.
- The release branch is frozen from the first of these runs to the end of the publish. A merge in between makes a new
  candidate, and every run starts again.
- The run of each step is recorded: its identifier and the commit it ran on.

## Do

- **Do** dispatch the scheduled suites on the candidate instead of waiting for the night, when the release cannot wait.
- **Do** check that the credentials of the publish, such as a registry token, are valid before the real run: a dry run
  does not prove them.
- **Do** decide every open pull request into the release branch before the freeze: merge it, or leave it for the
  next release.
- **Do** write the recovery plan before the real run: how to resume a partial publish, and how to deprecate a bad
  version and publish the next one.

## Don't

- **Don't** publish from a commit whose only test run was on a pull request: the merge can change the result.
- **Don't** merge into the release branch while it is frozen.
- **Don't** reuse a version number, and don't move or delete a tag: registries and tags are permanent, so a mistake
  is fixed by the next version.
