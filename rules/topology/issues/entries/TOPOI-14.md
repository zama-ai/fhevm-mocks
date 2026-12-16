---
id: TOPOI-14
tag: TODO
group: Code
title: No test below the repository root
short: No test runs the checks with the workspace root below the repository root.
---

## Gap

No test whose name says "below the repository root" runs the checks with the workspace root in a subfolder of the
repository.

## Fix

Add that test; it must fail on the faults of TOPOR-06.1 first.

Affects TOPOR-06.2.
