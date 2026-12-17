---
id: DISTI-10
tag: TODO
group: Code
title: No publish guard step in the Soldeer workflow
short: can-publish --to soldeer exists, but no Soldeer workflow step runs it; the owner decides whether one goes there.
---

## Gap

The DISTD-15 publish guard takes `--to npm`, `--to git` and `--to soldeer`, and the mirror engine runs `--to git` before
any step. No step of the Soldeer workflow runs `--to soldeer`, and DISTR-06 covers npm only.

## Fix

Owner decision, 2026-12-17 (MODEL 10.6, item 4): one more CI step in the Soldeer workflow runs `--to soldeer`. Whether
it goes there now is pending with the owner.

Affects DISTD-15.
