---
id: DISTI-07
tag: TODO
group: Code
title: The mirror is a shell script with no write guards
short: no mirror command; forge-mirror.sh writes fhevm-forge and does not guard tags, main or npm order.
---

## Gap

`forge-mirror.sh` and `forge-mirror-by-hand.sh` write one destination, with their arguments in the script, not in the
manifest. No writer guards that a tag never moves, that `main` moves only forward, or that npm holds a release before
the first write for it.

## Fix

Add `mirror <step> <key> <tag>`, ported from `forge-mirror.sh`, with its arguments from the manifest and the step that
moves `main` forward. Its result equals the live fhevm-forge for every release so far (rebuild and compare,
`--dry-run`). Then the two scripts become thin callers, then go. Needs DISTI-06.

Affects DISTR-11.3, DISTR-11.4, DISTR-11.6.
