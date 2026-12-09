---
id: QAR-08
tag: VIOLATED
group: Before publishing
title: Dependencies of the protocol line are at its newest release
short: Before every publish, each dependency that belongs to the protocol line of the release is at the newest stable release of that line, or the owner has recorded why not.
check: missing
evidence:
  - '`npm-manifest.json:16` pins `@fhevm/sdk` at `^0.14.4`, and npm has 0.14.8. Fix: move the pin to the newest 0.14 release, then sync and relock.'
---

A release of a protocol line works with one generation of the SDK, the Solidity library, and the vendored contracts.
A pin left on an old release of the line ships fixes that users miss, and makes users test against a version that
nobody runs any more.

## What the rule asks

- Each dependency of the protocol line is pinned in one source, and a tool applies the pin to every manifest and
  relocks.
- Before the publish, each pin is compared with the newest stable release of its line. A pin behind it moves, or the
  owner records why it stays.
- A raised floor of a peer dependency is a change users see, so it goes into the changelog (QAR-04).
- A package whose newest release is under another distribution tag than the default one is installed with an explicit
  version in every guide, so that users do not get another generation.

## Do

- **Do** read the changes between the old and the new release of each moved dependency before you move it.
- **Do** run the supply-chain checks of the repository on the new lockfiles before you push them.

## Don't

- **Don't** edit a pin in one manifest by hand: the next sync reverts it, and the checks reject it.
- **Don't** move to a release of the next protocol line: it belongs to another release line.
