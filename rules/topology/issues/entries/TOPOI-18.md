---
id: TOPOI-18
tag: TODO
group: Code
title: The banner limits are printed nowhere
short: No command prints how many first lines and first bytes of a file can hold a generated banner.
---

## Gap

TOPOD-15 and TOPOR-01.5 read a generated banner only within the first 15 lines and the first 4,096 bytes of a file.
`path-status --help` says only "its first lines say so", and no other command prints the limits, so the rule books
must state the numbers by hand.

## Fix

A test fails first, then `path-status --help` names both limits: "its first 15 lines, within the first 4,096 bytes,
say so". The rule books then cite the command instead of the numbers.

Affects TOPOD-15, TOPOR-01.5.
