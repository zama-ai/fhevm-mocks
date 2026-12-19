---
id: DISTI-07
tag: TODO
group: Code
title: No write has run through the mirror engine yet
severity: critical
short: forge-mirror.sh and forge-mirror-by-hand.sh call the mirror command, but no release has been mirrored through it.
---

## Gap

`./fhevm-npm-cli mirror <step> <key> (<tag> | --all)` (`fhevm-npm/base/mirror.ts`) guards that a tag never moves, that
`main` only moves forward, and that npm holds a release before the first write for it. `scripts/forge-mirror.sh` and
`scripts/forge-mirror-by-hand.sh` are thin callers of it, and `mirror verify --dry-run` rebuilds every release of
zama-ai/fhevm-forge so far, v0.13.0 to v0.14.2, byte for byte. But no release has been written through the engine yet,
so its write guards are proved by the offline tests only. No workflow of this branch calls the two scripts; the
unmerged branch `devex/alexb/v14/forge-mirror-workflow` carries a workflow that calls its own copy of
`forge-mirror.sh`.

## Fix

Mirror the next release through the engine, each write with the owner's go. Then remove the two scripts once nothing
calls them: the workflow of `devex/alexb/v14/forge-mirror-workflow` calls `mirror` instead, and the by-hand runs use
`mirror` directly.

Affects DISTR-11.3, DISTR-11.4, DISTR-11.6.
