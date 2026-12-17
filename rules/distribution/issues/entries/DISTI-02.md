---
id: DISTI-02
tag: TODO
group: Code
title: distribution is an array, and the data has no destinations
short: distribution is ["mirror"] on one entry; DISTR-01.1-01.6 need the object shape and every payload declared.
---

## Gap

`distribution` is an array, and only `./hardhat/v2/fhevm-hardhat-template/pkg` carries it (`["mirror"]`). The schema
and the loader have no object shape, so no check can decide DISTR-01.1 to DISTR-01.6. Seven places state a default for
an entry without `distribution`, and they disagree.

## Fix

One change, schema, loader and data together, since the strict loader rejects today's data:

1. The schema: the object shape, with a `$comment` per sub-rule and a mutant per constraint failing first; the rule
   that `consumerTests` requires `npm` (DISTR-01.1) last, after the previous generation's consumer tests are deleted.
2. The loader in `fhevm-npm/manifest.ts`, and every reader of the array or of `inventory.mirror`, including
   `check mirror` and `make check-mirror`; the hidden default goes wherever it is written.
3. The data: a `distribution` on every payload. The Hardhat 3 template becomes `published`, with a `versions.json`
   entry `0.0.0` and a `dev` owner; its `package.json` keeps `private: true`, its manifest entry drops `private`. The
   Hardhat 2 template becomes `internal-consumer`, its tooling reworked so `check scripts` passes without the
   mirror-only exemptions.

Affects DISTR-01.1, DISTR-01.2, DISTR-01.3, DISTR-01.4, DISTR-01.5, DISTR-01.6.
