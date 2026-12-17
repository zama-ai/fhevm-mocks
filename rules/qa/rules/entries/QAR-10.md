---
id: QAR-10
tag: GAP
group: After publishing
title: Every channel carries the release, built from the same commit
short: After every publish, each channel that users install from, as the package registry, the mirror repositories, and the Solidity package index, carries the new version, with the same files built from the same commit.
check: script
evidence:
  - 'Gap, loose check: `./fhevm-npm-cli check distribution exists|npm|soldeer|git --all` (DISTR-08 to DISTR-11) checks each channel against its render, and `@fhevm/forge` 0.14.1 and 0.14.2 are on Soldeer as the guide says; but no check reads the guides for the channels they offer, and the mirror is checked after it is pushed, not before (DISTR-11, issue DISTI-07).'
---

Users install a package from the channel their tools use: npm, a git mirror for `forge install`, Soldeer. A channel
that lags, or carries other files, gives its users another release than the one the others get.

## What the rule asks

- The channels of each package are declared, and every guide offers only those.
- After the publish to the registry, each other channel receives the same version, with the same files: each copy is
  checked against its source, the render of the release commit (DISTD-06), never against another copy. The checks are
  `./fhevm-npm-cli check distribution exists|npm|soldeer|git` (DISTR-08 to DISTR-11).
- A channel that cannot carry the release yet is marked as such in every guide that names it.
- The permanent steps of a channel, as a tag on a mirror, come last, after the checks of QAR-05.

## Do

- **Do** check each channel against its render: same version, same files (DISTR-09 to DISTR-11).
- **Do** keep the mirror steps resumable, so that a failed run continues where it stopped.

## Don't

- **Don't** check a channel against another channel: two copies can agree and both be wrong.
- **Don't** offer a channel in a guide before it carries the release.
