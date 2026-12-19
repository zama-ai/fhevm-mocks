---
id: CONSI-02
tag: TODO
group: Code
title: test-consumer allows --output or TMPDIR inside the workspace checkout
short: '`test-consumer` refuses only the filesystem root as an output directory, allowing an install inside the workspace root.'
---

## Gap

`test-consumer` accepts an explicit `--output` path or a `TMPDIR` below the workspace root, where Node can walk up
to the root's `node_modules` and satisfy undeclared dependencies.

## Fix

A test fails first when `--output` or `TMPDIR` resolves inside the workspace root. Then refuse any destination at or
under the workspace root in `fhevm-npm/base/test-consumer.ts`.

Affects CONSR-02.1.
