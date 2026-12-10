---
id: QAR-10
tag: VIOLATED
group: After publishing
title: Every channel carries the release, built from the same commit
short: After every publish, each channel that users install from, as the package registry, the mirror repositories, and the Solidity package index, carries the new version, with the same files built from the same commit.
check: missing
evidence:
  - '`foundry/forge-fhevm-std/docs/installation.md:115` says that `@fhevm/forge` is not on Soldeer, although the guide offers Soldeer as an install method. Fix: publish to Soldeer, or remove the method from the guide.'
---

Users install a package from the channel their tools use: npm, a git mirror for `forge install`, Soldeer. A channel
that lags, or carries other files, gives its users another release than the one the others get.

## What the rule asks

- The channels of each package are declared, and every guide offers only those.
- After the publish to the registry, each other channel receives the same version, with the same files: a mirror is
  built from the published files, and checked against them before it is pushed.
- A channel that cannot carry the release yet is marked as such in every guide that names it.
- The permanent steps of a channel, as a tag on a mirror, come last, after the checks of QAR-05.

## Do

- **Do** check each channel against the registry: same version, same files.
- **Do** keep the mirror steps resumable, so that a failed run continues where it stopped.

## Don't

- **Don't** build a mirror from the git tree when the registry holds build output: the files differ.
- **Don't** offer a channel in a guide before it carries the release.
