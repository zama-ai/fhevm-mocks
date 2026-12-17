---
id: DISTI-05
tag: TODO
group: Code
title: npm and the Git copy compared only in the Soldeer workflow
short: no check distribution npm-equals-git; the comparison lives in the Soldeer workflow's prepare job.
---

## Gap

The `prepare` job of `sdk-cleartext-publish-forge-soldeer.yml` compares what npm publishes with the payload, at publish
time only. No command decides DISTR-07.1 on the checked-out commit.

## Fix

Add `check distribution npm-equals-git <key>`: `npm pack --dry-run` against the tracked files, path by path and byte by
byte, shown failing first on a mutant. Then move the workflow's comparison onto it. Needs the data of DISTI-02.

Affects DISTR-07.1.
