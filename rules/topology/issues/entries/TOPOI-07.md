---
id: TOPOI-07
tag: TODO
group: Code
title: Glob entries never shown failing
short: No test shows check workspaces failing on a glob entry in the real tree.
---

## Gap

`check workspaces` has the check of TOPOR-03.1, but no test shows it failing in the real tree.

## Fix

Add a test that fails on a glob entry in a copy of the real tree.

Affects TOPOR-03.1.
