---
id: DISTI-06
tag: TODO
group: Code
title: No network check of the destinations
short: no check distribution exists | npm | soldeer | git; parts live in forge-mirror.sh and the Soldeer verify job.
---

## Gap

No command reads the destinations and compares them with the renders. `forge-mirror.sh` (steps `npm` and
`final-check`) and the Soldeer workflow's `verify` job each check one part, at publish time only.

## Fix

Add `check distribution exists | npm | soldeer | git <key>`, with `--release X.Y.Z` or `--all`, exit 2 when it cannot
decide; reuse the steps above. Run them in the release workflow and in `/check-before-publish`. QAR-10 and QAR-14 move
onto them: a copy is checked against its source, never against another copy. Needs the data of DISTI-02.

Affects DISTR-08.1, DISTR-08.2, DISTR-08.3, DISTR-09.1, DISTR-09.2, DISTR-10.1, DISTR-10.2, DISTR-10.3, DISTR-11.1,
DISTR-11.2, DISTR-11.4, DISTR-11.5.
