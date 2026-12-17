---
id: DISTI-04
tag: TODO
group: Code
title: No publish guard
short: distribution can-publish and check distribution guards do not exist.
---

## Gap

No command answers whether the manifest marks a payload npm-published (DISTD-15), and no workflow job that publishes to
npmjs.com asks. `sdk-cleartext-publish-package.yml` publishes through an npm-publish action with no such step.

## Fix

Add `distribution can-publish <key> --to npm`, and `check distribution guards`, which reads `.github/workflows/`. Show
the check failing on the publish workflow of the Hardhat 2 plugin first, then add the guard to the release workflow and
to every per-package publish workflow, on the same payload expression as the job chain's `publish pack`.

The guard also takes over the branch gate of `sdk-cleartext-publish-package.yml`, whose `ALLOWED_REF` is written by
hand for each release line: it computes the release branch from VERSD-05. The gate runs before checkout today, so that
nothing of a refused ref runs; the fix keeps that property, for example by reading the manifest of the release branch
itself, never of the ref under test.

Affects DISTR-06.1, DISTR-06.2.
