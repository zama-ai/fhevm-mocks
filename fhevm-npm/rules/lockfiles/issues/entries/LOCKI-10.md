---
id: LOCKI-10
tag: TODO
group: Code
title: check consumer-lockfiles accepts a link node
severity: critical
short: 'A payload node with link: true passes check consumer-lockfiles.'
---

## Gap

`fhevm-npm/base/checks/consumer-lockfiles.ts:168-172` take a `link: true` node as a pin of the package it links to; LOCKR-03.1 forbids it.

## Fix

A test fails first on a payload node turned into `link: true` in a copy of the real tree. Then it is a LOCKR-03.1
finding.

Affects LOCKR-03.1.
