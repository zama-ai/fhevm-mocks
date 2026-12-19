---
id: DISTD-08
tag: STABLE
group: Destinations
name: Since
short: "The first release a destination must hold, and from which it holds every release of its branch's line; `null`: none from here yet."
---

## Definition

The `since` of a DISTD-02 destination (`npm.since`, `git.history.since`, `soldeer.since`) is the first VERSD-04 release
the destination must hold, and from which it must hold every release `X.Y.Z` of the VERSD-05 line of this branch
(DISTD-04), in SemVer precedence: each release branch declares only what it distributes. `null`: no release from here
yet.
Which keys are written, and when: DISTR-01.

## Test

`./fhevm-npm-cli list-distributions` prints each `since` (planned).
