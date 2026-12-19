---
id: GENEI-10
tag: TODO
group: Code
title: No check reads the test script of a family dev package
severity: medium
short: Nothing checks that the script test of a family dev package leaves the upgrade suite out.
---

## Gap

`check generations` reads the `test:upgrade` scripts only. A `test` script that runs the upgrade suite passes, and the
suite then runs for the previous generation too, against a stack that is gone.

## Fix

A test fails first on a `test` script that runs `test:upgrade`. Then `rules/generations/checks/GENER-02.7.cel` reads the `test` scripts.

Affects GENER-02.7.
