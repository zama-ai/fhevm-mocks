---
id: DISTD-11
tag: STABLE
group: Git mirror
name: Import
short: Bringing the changes of a two-way Git destination, from base to theirs, back into the payload.
---

## Definition

An import, for a `two-way` DISTD-10 destination, writes into the payload the changes of theirs since base, reversing
the DISTD-06 render: a rendered range goes back to its `file:` link. It moves base to theirs. The first import has no
base: a person resolves each difference. What it skips and refuses:
DISTR-12.

## Test

`./fhevm-npm-cli mirror import <key> --dry-run` prints what it would write (planned).
