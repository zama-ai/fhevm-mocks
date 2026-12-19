---
id: GENEI-06
tag: TODO
group: Code
title: No check reads which generation the Makefile tests for the upgrade
severity: high
short: Nothing checks that the Makefile runs the upgrade scripts of the current dev package only.
---

## Gap

The `Makefile` targets that run `test:upgrade` and `test:upgrade:fast` use the current generation today, and no check reads them.

## Fix

A test fails first on a Makefile target that runs `test:upgrade` in the previous generation. Then `check --rule GENER-02` reads the targets.

Affects GENER-02.6.
