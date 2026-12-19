---
id: LOCKI-04
tag: TODO
group: Code
title: Nothing detects a write that LOCKR-01.3 forbids
severity: high
short: "Only test-consumer refuses a link node, at test time and for the consumer's own file: dependencies; nothing else detects a consumer lockfile that npm install rewrote."
---

## Gap

`fhevm-npm/base/test-consumer.ts:517`, `:1158` refuse a `link: true` node of the consumer's own `file:` dependencies, at test time only; a `link: true` node of a transitive payload, or any other trace of `npm install` in the holder, passes every check.

## Fix

A test fails first on a consumer lockfile that `npm install` rewrote (a `link: true` node of a transitive payload). Then
a check reports it; or the owner decides that no tool can decide LOCKR-01.3, and the rule says so.

Affects LOCKR-01.3.
