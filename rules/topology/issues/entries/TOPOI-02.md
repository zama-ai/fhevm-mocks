---
id: TOPOI-02
tag: TODO
group: Code
title: A key written twice
short: check manifest-coverage misses a key written twice in packages.
---

## Gap

`JSON.parse` keeps the last of two equal keys, so a key written twice in `packages` passes.

## Fix

Add a test with a key written twice that fails first, then read the raw keys of `packages`, as `jq --stream` does in
`TOPOR-01.check.sh`.

Affects TOPOR-01.2.
