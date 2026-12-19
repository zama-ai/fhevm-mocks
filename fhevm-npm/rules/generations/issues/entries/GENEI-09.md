---
id: GENEI-09
tag: TODO
group: Code
title: No test proves that the checks only read
severity: medium
short: Nothing fails when a check writes the workspace.
---

## Gap

No test runs the `./fhevm-npm-cli check` commands on a read-only copy of the workspace, so a check that writes a file would pass.

## Fix

A test runs every check command on a copy of the workspace and fails when a file of it changed.

Affects GENER-05.2.
