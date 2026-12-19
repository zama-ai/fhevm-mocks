---
id: TOPOI-23
tag: TODO
group: Code
title: The below-root test is judged by its name
severity: medium
short: The TOPOR-06.1 check passes when any one test is named `below the repository root`, whatever checks it runs.
---

## Gap

The check of TOPOR-06.1 looks in `fhevm-npm/test/` for one test, not skipped, whose name contains `below the
repository root`. It does not see which checks that test runs, nor whether each check that obtains a repository root
has one. Today `check generation-parity` obtains a repository root; its tests run the workspace one folder below the
repository root, and none of them has that name.

## Fix

A test fails first on a check that obtains a repository root and has no test of that name. Then the check pairs each
check that obtains a repository root with a test of that name that runs it.

Affects TOPOR-06.1.
