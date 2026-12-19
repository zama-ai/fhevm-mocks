---
id: LOCKI-03
tag: TODO
group: Code
title: A missing consumer lockfile is reported twice
severity: low
short: check lockfiles reports a missing consumer lockfile under NR-64 and check scripts reports it again under NR-54.
---

## Gap

`fhevm-npm/base/checks/scripts.ts:469-475` reports the consumer lockfile LOCKR-01.1 requires a second time, under `NR-54`; NEW-RULE-HEADER point 11 asks for each finding once.

## Fix

With TOPO Doc and the owner of NR-54: a test with the lockfile removed shows two lines first, then `check scripts` no
longer reports it.

Affects LOCKR-01.1.
