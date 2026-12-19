---
id: GENEI-14
tag: TODO
group: Code
title: No check reads a cleartext value outside the faces
severity: high
short: Nothing checks that a value of cleartext-config.json is written by hand in no other file.
---

## Gap

`check cleartext-config` compares the faces only. A file that writes a value of `cleartext-config.json` by hand passes.

## Fix

A test fails first on a hand-written copy of a value. Then `check --rule GENER-04` reads the files that hold one.

Affects GENER-04.2.
