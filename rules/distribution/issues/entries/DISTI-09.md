---
id: DISTI-09
tag: TODO
group: Code
title: final-check fails on the releases before the forge install marker
short: mirror final-check v0.14.0 and v0.14.1 fail; their README lacks consumer-test-forge, and no backfill is chosen.
---

## Gap

The consumer test reads two markers in the installed README: `<!-- consumer-test: ` (the quickstart) and
`<!-- consumer-test-forge: ` (the `foundry.toml` of a `forge install`). The engine chooses the backfill only for a
README without the first. The READMEs of v0.14.0 and v0.14.1 have the first and not the second, so
`mirror final-check` of those releases runs the full test and fails: "README forge install markers gave [ ], expected
[foundry.toml]". The same test with `--backfill` passes on both, from zama-ai/fhevm-forge.

## Fix

A release whose README lacks any marker the consumer test reads predates the markers: the engine chooses the backfill
for it, as for v0.13.0 and v0.13.1, and only before the first release whose README has them all.
`forge-mirror-by-hand.sh` decides the same way which releases read their versions from the tag.

Affects DISTR-11.2.
