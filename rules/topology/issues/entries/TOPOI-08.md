---
id: TOPOI-08
tag: TODO
group: Code
title: Shared member names never shown failing
short: No test shows check workspaces failing on a name held by two published members in the real tree.
---

## Gap

`check workspaces` has the check of TOPOR-03.4, but no test shows it failing in the real tree.

## Fix

Add a test that fails on two published members with one name, in a copy of the real tree.

Affects TOPOR-03.4.
