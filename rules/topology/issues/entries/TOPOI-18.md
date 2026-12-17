---
id: TOPOI-18
tag: TODO
group: Code
title: The banner line limit is printed nowhere
short: No command prints how many first lines of a file can hold a generated banner.
---

## Gap

TOPOD-15 and TOPOR-01.5 read a generated banner only in the first 15 lines of a file. `path-status --help` says only
"its first lines say so", and no other command prints the limit, so the rule books must state the number by hand.

## Fix

A test fails first, then `path-status --help` names the limit: "its first 15 lines say so". The rule books then cite
the command instead of the number.

Affects TOPOD-15, TOPOR-01.5.
