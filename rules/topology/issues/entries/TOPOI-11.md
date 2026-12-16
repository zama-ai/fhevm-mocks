---
id: TOPOI-11
tag: TODO
group: Code
title: A target of another kind never shown failing
short: No test shows the ownership checks failing on a publishedRelPath whose target is not a published entry.
---

## Gap

No test shows the check of TOPOR-05.2 failing on a `publishedRelPath` whose target is an entry of another kind.

## Fix

Add a test that fails on such a target.

Affects TOPOR-05.2.
