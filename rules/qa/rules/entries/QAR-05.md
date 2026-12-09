---
id: QAR-05
tag: VIOLATED
group: After publishing
title: Check the release as a user receives it
short: After every publish, each artefact is installed from its public source, with no credentials, into a fresh project that follows the README, and its provenance names the commit that the release tag then points to.
check: missing
evidence:
  - '`foundry/forge-fhevm-std/docs/quickstart.md:73` tells users to install from the `zama-ai/fhevm-forge` repository, which is private, so an unauthenticated install fails. Fix: make the mirror public, or lead the guide with an install that works.'
---

The tests of the repository use local copies and the credentials of the team. A user has neither. A release can pass
every internal test and still fail to install, because a mirror is private, a registry hides a new version, or a
README installs the wrong version of a dependency.

## What the rule asks

- After the publish, each artefact is installed as a user would: from the public registry, mirror, or package index,
  with no token and no local copy, into a new project.
- The new project follows the install section and the quickstart of the README exactly, and its tests pass.
- The provenance of each published package names one commit, the same for every package of the release. The release
  tag and the GitHub release point to that commit.
- The tags and the releases are created only after these checks pass, because they cannot be moved afterwards.

## Do

- **Do** run the install from a network and a machine with no access to private repositories, or with the
  credentials removed.
- **Do** compare each published tarball with the one that the publish workflow built.
- **Do** give the tag its commit explicitly, from the provenance, not from the tip of a branch.

## Don't

- **Don't** count an install that used a team credential as a user install: it hides a private mirror.
- **Don't** create a tag or a release before the install passes: a tag is permanent.
- **Don't** check only that a version exists in the registry: a version can exist and still fail to install or to run.
