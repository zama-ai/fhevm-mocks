---
id: PAYLI-03
tag: TODO
group: Code
title: 'Makefile compile targets calling pack:tarball are unchecked'
severity: high
short: '`PAYLR-03.3.cel` checks dev owner `package.json#scripts.compile`, but no check inspects Makefile compile targets.'
---

## Gap

A Makefile compile target adding `pack:tarball` as a prerequisite or recipe step passes every check today.

## Fix

A test fails first on a Makefile compile target invoking `pack:tarball`. Then check Makefile compile targets in
`fhevm-npm/base/checks/payload-contents-rules.ts`.

Affects PAYLR-03.3.
