---
id: CONSI-05
tag: TODO
group: Code
title: check scripts requires --test-concurrency=1 on every node --test consumer fixture
severity: medium
short: '`validateScripts` enforces `--test-concurrency=1` on all `node --test` consumer fixtures, even those sharing no external state.'
---

## Gap

`validateRunnableConsumer` in `fhevm-npm/base/checks/scripts.ts` rejects any registered consumer whose `test` script
runs `node --test` without `--test-concurrency=1`, even when its tests run on isolated in-process networks and share
no external state.

## Fix

A test fails first on an isolated in-process `node --test` consumer fixture without `--test-concurrency=1`. Then
remove the blanket `--test-concurrency=1` check in `fhevm-npm/base/checks/scripts.ts` and rely on `CONSR-04.1`'s
prompt.

Affects CONSR-04.1.
