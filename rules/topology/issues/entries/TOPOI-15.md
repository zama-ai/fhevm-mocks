---
id: TOPOI-15
tag: TODO
group: Code
title: The gate runs checks before check manifest-coverage
short: The recipe check-npm-cli-pre-build runs check foundry and check json-schemas before check manifest-coverage.
---

## Gap

In the `Makefile`, `check-npm-cli-pre-build` runs `check foundry` and `check json-schemas` before `check
manifest-coverage`, and both load the workspace manifest.

## Fix

Move `check manifest-coverage` first, after `check fhetest-consistency` only; `TOPOR-06.check.sh` then prints nothing
for TOPOR-06.3.

Affects TOPOR-06.3.
