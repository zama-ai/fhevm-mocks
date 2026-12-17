---
id: DISTI-07
tag: TODO
group: Code
title: The mirror is still written by a shell script with no write guards
short: the mirror command guards tags, main and npm order, but forge-mirror.sh still writes fhevm-forge.
---

## Gap

`./fhevm-npm-cli mirror <step> <key> (<tag> | --all)` (`fhevm-npm/base/mirror.ts`) takes its arguments from the
manifest, guards that a tag never moves, that `main` only moves forward, and that npm holds a release before the first
write for it, and has the step that moves `main` forward. `mirror verify --dry-run` rebuilds every release of
zama-ai/fhevm-forge so far, v0.13.0 to v0.14.2, byte for byte. But `forge-mirror.sh` and `forge-mirror-by-hand.sh`,
which the workflows and the release run, still write the destination, without those guards.

## Fix

Make `forge-mirror.sh` and `forge-mirror-by-hand.sh` thin callers of `mirror`, then remove them; each step needs the
owner's go before it writes to zama-ai/fhevm-forge.

Affects DISTR-11.3, DISTR-11.4, DISTR-11.6.
