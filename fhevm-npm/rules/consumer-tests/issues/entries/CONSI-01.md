---
id: CONSI-01
tag: TODO
group: Code
title: 'Callers invoking internal test:consumer:* stages pass check scripts'
severity: medium
short: 'No check refuses a Makefile target or workflow step that invokes an internal `test:consumer:*` stage instead of `test:consumer`.'
---

## Gap

A Makefile target or workflow step running `npm run test:consumer:dev` (or another `test:consumer:*` stage) instead
of the public `test:consumer` entry point passes every check.

## Fix

A test fails first on a Makefile target or workflow calling `test:consumer:*`. Then check Makefile and workflow files
for direct `test:consumer:*` calls in `fhevm-npm/base/checks/consumer-tests-rules.ts`.

Affects CONSR-01.1.
