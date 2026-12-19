---
id: DISTI-08
tag: TODO
group: Code
title: No two-way push
severity: critical
short: no push of a two-way destination through mirror-<tag> and a pull request; no import has run here.
---

## Gap

`check distribution git-sync <key>` prints the state of a two-way destination and checks the base invariant, the
import of theirs, owned values and destination-only files; `mirror import <key>` merges theirs into this repository
and records `git.sync.base`. No command pushes a two-way destination: no `mirror-<tag>` branch, no pull request. No
import has run on this repository: every two-way entry has no base.

## Fix

Add the push through `mirror-<tag>` and a pull request that merges exactly the tested mirror commit, only in state
"in sync" or "ahead". Run the first import, then the first push. Needs DISTI-07.

Affects DISTR-12.1, DISTR-12.2, DISTR-12.3, DISTR-12.4, DISTR-12.5.
